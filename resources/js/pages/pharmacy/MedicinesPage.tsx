import { useState, useEffect, useMemo } from 'react';
import { router, usePage } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import PageHeader from '@/components/PageHeader';
import {
  Pill, Plus, Search, Filter, Edit2, Trash2, Layers, Check, X,
  AlertCircle, Package, ArrowLeft, RefreshCw, Barcode, ShieldAlert, Calendar, AlertTriangle
} from 'lucide-react';
import {
  PharmacyMedicine, PharmacyUnit, PharmacyBatch,
  formatMultiUnitStock, calculateDaysUntilExpiry
} from '@/lib/pharmacy';
import {
  PackagingUnitTier,
  getLargestUnitIndex,
  deriveTierPricesFromLargest,
  computeBaseCostPerUnit,
} from '@/lib/pharmacy-pricing';
import { toast } from 'sonner';

type PackagingUnitDraft = PackagingUnitTier;

function getDefaultBatchExpiryDate(): string {
  const futureDate = new Date();
  futureDate.setFullYear(futureDate.getFullYear() + 2);
  return futureDate.toISOString().split('T')[0];
}

function generateOpeningBatchNumber(): string {
  return `INIT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function getSafeUnitIndex(index: number, unitList: PackagingUnitDraft[]): number {
  if (unitList.length === 0) return 0;
  if (index >= 0 && index < unitList.length) return index;
  const baseIdx = unitList.findIndex(u => u.is_base_unit);
  return baseIdx >= 0 ? baseIdx : unitList.length - 1;
}

function calculateBaseStock(quantityInput: string, entryUnit?: PackagingUnitDraft): number {
  const qty = parseFloat(quantityInput);
  if (!Number.isFinite(qty) || qty < 0) return 0;
  const multiplier = Math.max(1, Number(entryUnit?.multiplier_to_base) || 1);
  return Number((qty * multiplier).toFixed(3));
}

function formatExpiryForInput(rawExpiry?: string | null): string {
  if (!rawExpiry) return getDefaultBatchExpiryDate();
  return String(rawExpiry).split('T')[0].split(' ')[0] || getDefaultBatchExpiryDate();
}

const COMMON_DOSAGE_FORMS = [
  'Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Ointment',
  'Cream', 'Drops', 'Inhaler', 'Solution', 'Gel', 'Suppository', 'Sachet', 'Vial'
];

const COMMON_CATEGORIES = [
  'Antibiotic', 'Analgesic / Pain Relief', 'Antihistamine / Allergy', 'Antihypertensive',
  'Antidiabetic', 'Gastrointestinal / Antacid', 'Vitamins & Supplements', 'Respiratory',
  'Cardiovascular', 'Topical / Dermatological', 'Dental Therapeutics', 'Other'
];

export default function MedicinesPage() {
  const { currentStore, formatCurrency, user, refreshData } = useApp();
  const { url } = usePage();
  const navigate = (url: string) => router.visit(url);
  const canWriteCatalog = !['dispensary_tech', 'dispenser', 'cashier', 'billing_clerk'].includes(user?.role || '');

  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [units, setUnits] = useState<PharmacyUnit[]>([]);
  const [batches, setBatches] = useState<PharmacyBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(() => {
    const query = url.includes('?') ? url.split('?')[1] : '';
    return new URLSearchParams(query).get('filter') === 'low_stock';
  });

  useEffect(() => {
    const query = url.includes('?') ? url.split('?')[1] : '';
    if (new URLSearchParams(query).get('filter') === 'low_stock') {
      setLowStockOnly(true);
    }
  }, [url]);

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<PharmacyMedicine | null>(null);

  // Form Fields
  const [brandName, setBrandName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState(COMMON_CATEGORIES[0]);
  const [dosageForm, setDosageForm] = useState(COMMON_DOSAGE_FORMS[0]);
  const [strength, setStrength] = useState('500mg');
  const [manufacturer, setManufacturer] = useState('');
  const [requiresPrescription, setRequiresPrescription] = useState(false);
  const [isControlled, setIsControlled] = useState(false);
  const [isHighAlert, setIsHighAlert] = useState(false);
  const [reorderLevel, setReorderLevel] = useState('10');
  const [storageConditions, setStorageConditions] = useState('Room Temperature (15-25°C)');
  const [description, setDescription] = useState('');

  // Multi-unit packaging rules in modal
  // Default: Box (100 tablets), Strip (10 tablets), Tablet (1 tablet)
  const [packagingUnits, setPackagingUnits] = useState<PackagingUnitDraft[]>([
    { unit_name: 'Box', is_base_unit: false, multiplier_to_base: 100, price: 15.00, cost_price: 10.00, is_default_selling: false },
    { unit_name: 'Strip', is_base_unit: false, multiplier_to_base: 10, price: 1.50, cost_price: 1.00, is_default_selling: true },
    { unit_name: 'Tablet', is_base_unit: true, multiplier_to_base: 1, price: 0.15, cost_price: 0.10, is_default_selling: false },
  ]);
  const [manualCostOverrides, setManualCostOverrides] = useState<Set<number>>(() => new Set());
  const [manualPriceOverrides, setManualPriceOverrides] = useState<Set<number>>(() => new Set());

  // Initial / Direct Stock & Batch Fields
  const [stockQuantity, setStockQuantity] = useState('0');
  const [stockEntryUnitIndex, setStockEntryUnitIndex] = useState(2);
  const [initialEditingBaseStock, setInitialEditingBaseStock] = useState(0);
  const [batchNumber, setBatchNumber] = useState('');
  const [batchExpiryDate, setBatchExpiryDate] = useState('');

  const loadData = async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [medRes, unitRes, batchRes] = await Promise.all([
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id).order('brand_name', { ascending: true }),
        api.from('pharmacy_units').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_batches').select('*').eq('store_id', currentStore.id),
      ]);

      if (medRes.data) setMedicines(medRes.data);
      if (unitRes.data) setUnits(unitRes.data);
      if (batchRes.data) setBatches(batchRes.data);
    } catch (e) {
      console.error('[MedicinesPage] Load error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentStore?.id]);

  const largestUnitIndex = useMemo(() => getLargestUnitIndex(packagingUnits), [packagingUnits]);
  const largestUnit = largestUnitIndex >= 0 ? packagingUnits[largestUnitIndex] : undefined;
  const baseUnitDraft = useMemo(() => packagingUnits.find(u => u.is_base_unit), [packagingUnits]);

  const safeStockUnitIdx = getSafeUnitIndex(stockEntryUnitIndex, packagingUnits);
  const selectedStockUnit = packagingUnits[safeStockUnitIdx];
  const editingActiveBatchCount = useMemo(() => {
    if (!editingMedicine) return 0;
    return batches.filter(b => b.medicine_id === editingMedicine.id && b.status === 'active').length;
  }, [editingMedicine, batches]);

  const previewBaseStock = useMemo(
    () => calculateBaseStock(stockQuantity, selectedStockUnit),
    [stockQuantity, selectedStockUnit]
  );

  const openNewModal = () => {
    setEditingMedicine(null);
    setBrandName('');
    setGenericName('');
    setBarcode('');
    setSku(`MED-${Math.floor(1000 + Math.random() * 9000)}`);
    setCategory(COMMON_CATEGORIES[0]);
    setDosageForm(COMMON_DOSAGE_FORMS[0]);
    setStrength('500mg');
    setManufacturer('');
    setRequiresPrescription(false);
    setReorderLevel('10');
    setStorageConditions('Room Temperature (15-25°C)');
    setDescription('');
    setPackagingUnits([
      { unit_name: 'Box', is_base_unit: false, multiplier_to_base: 100, price: 15.00, cost_price: 10.00, is_default_selling: false },
      { unit_name: 'Strip', is_base_unit: false, multiplier_to_base: 10, price: 1.50, cost_price: 1.00, is_default_selling: true },
      { unit_name: 'Tablet', is_base_unit: true, multiplier_to_base: 1, price: 0.15, cost_price: 0.10, is_default_selling: false },
    ]);
    setManualCostOverrides(new Set());
    setManualPriceOverrides(new Set());
    setStockQuantity('0');
    setStockEntryUnitIndex(2);
    setInitialEditingBaseStock(0);
    setBatchNumber(generateOpeningBatchNumber());
    setBatchExpiryDate(getDefaultBatchExpiryDate());
    setShowModal(true);
  };

  const openEditModal = (med: PharmacyMedicine) => {
    setEditingMedicine(med);
    setBrandName(med.brand_name);
    setGenericName(med.generic_name);
    setBarcode(med.barcode || '');
    setSku(med.sku || '');
    setCategory(med.category || COMMON_CATEGORIES[0]);
    setDosageForm(med.dosage_form || COMMON_DOSAGE_FORMS[0]);
    setStrength(med.strength || '');
    setManufacturer(med.manufacturer || '');
    setRequiresPrescription(med.requires_prescription);
    setIsControlled(Boolean(med.is_controlled));
    setIsHighAlert(Boolean(med.is_high_alert));
    setReorderLevel(String(med.reorder_level || 10));
    setStorageConditions(med.storage_conditions || 'Room Temperature (15-25°C)');
    setDescription(med.description || '');

    const medBatchesForCost = batches.filter(b => b.medicine_id === med.id && Number(b.cost_per_base_unit || 0) > 0);
    const fallbackBaseCost = medBatchesForCost.length > 0 ? Number(medBatchesForCost[0].cost_per_base_unit) : 0;

    const existingUnits = units.filter(u => u.medicine_id === med.id);
    if (existingUnits.length > 0) {
      const mapped = existingUnits.map(u => {
        const mult = Math.max(1, Number(u.multiplier_to_base) || 1);
        const rawCost = Number(u.cost_price || 0);
        const effectiveCost = rawCost > 0 ? rawCost : (fallbackBaseCost > 0 ? Number((fallbackBaseCost * mult).toFixed(2)) : 0);
        return {
          id: u.id,
          unit_name: u.unit_name,
          is_base_unit: u.is_base_unit,
          multiplier_to_base: u.multiplier_to_base,
          price: u.price,
          cost_price: effectiveCost,
          barcode: u.barcode || '',
          is_default_selling: u.is_default_selling,
        };
      });
      setPackagingUnits(mapped);
      const baseIdx = mapped.findIndex(u => u.is_base_unit);
      setStockEntryUnitIndex(baseIdx >= 0 ? baseIdx : mapped.length - 1);
    } else {
      setPackagingUnits([
        { unit_name: 'Piece', is_base_unit: true, multiplier_to_base: 1, price: 1.00, cost_price: 0.50, is_default_selling: true },
      ]);
      setStockEntryUnitIndex(0);
    }
    setManualCostOverrides(new Set());
    setManualPriceOverrides(new Set());

    const activeBatches = batches.filter(b => b.medicine_id === med.id && b.status === 'active');
    const existingBaseStock = Number(
      activeBatches.reduce((sum, b) => sum + (Number(b.current_stock_base) || 0), 0).toFixed(3)
    );
    setInitialEditingBaseStock(existingBaseStock);
    setStockQuantity(String(existingBaseStock));

    if (activeBatches.length === 1) {
      setBatchNumber(activeBatches[0].batch_number || generateOpeningBatchNumber());
      setBatchExpiryDate(formatExpiryForInput(activeBatches[0].expiry_date));
    } else {
      setBatchNumber(generateOpeningBatchNumber());
      setBatchExpiryDate(getDefaultBatchExpiryDate());
    }

    setShowModal(true);
  };

  const handleAddUnitRow = () => {
    setPackagingUnits(prev => {
      const next = [
        ...prev,
        { unit_name: '', is_base_unit: false, multiplier_to_base: 1, price: 0, cost_price: 0, is_default_selling: false }
      ];
      return deriveTierPricesFromLargest(next, getLargestUnitIndex(next), manualCostOverrides, manualPriceOverrides);
    });
  };

  const handleRemoveUnitRow = (index: number) => {
    if (packagingUnits.length <= 1) {
      toast.error('At least one packaging unit is required.');
      return;
    }
    const shiftOverrides = (set: Set<number>) => {
      const next = new Set<number>();
      set.forEach(i => {
        if (i < index) next.add(i);
        else if (i > index) next.add(i - 1);
      });
      return next;
    };
    const nextCostOverrides = shiftOverrides(manualCostOverrides);
    const nextPriceOverrides = shiftOverrides(manualPriceOverrides);
    setManualCostOverrides(nextCostOverrides);
    setManualPriceOverrides(nextPriceOverrides);

    const nextUnits = packagingUnits.filter((_, i) => i !== index);
    setPackagingUnits(
      deriveTierPricesFromLargest(nextUnits, getLargestUnitIndex(nextUnits), nextCostOverrides, nextPriceOverrides)
    );
    setStockEntryUnitIndex(prev => {
      if (prev === index) return getSafeUnitIndex(-1, nextUnits);
      if (prev > index) return prev - 1;
      return prev;
    });
  };

  const handleSetBaseUnit = (index: number) => {
    setPackagingUnits(prev => {
      const updated = prev.map((u, i) => ({
        ...u,
        is_base_unit: i === index,
        multiplier_to_base: i === index ? 1 : (u.multiplier_to_base <= 1 ? 10 : u.multiplier_to_base),
      }));
      return deriveTierPricesFromLargest(updated, getLargestUnitIndex(updated), manualCostOverrides, manualPriceOverrides);
    });
  };

  const handleUpdateUnitCost = (idx: number, val: number) => {
    const safeVal = Number.isFinite(val) && val >= 0 ? val : 0;
    if (idx === largestUnitIndex) {
      setPackagingUnits(prev => {
        const updated = prev.map((item, i) => (i === idx ? { ...item, cost_price: safeVal } : item));
        return deriveTierPricesFromLargest(updated, getLargestUnitIndex(updated), manualCostOverrides, manualPriceOverrides);
      });
      return;
    }
    setManualCostOverrides(prev => new Set(prev).add(idx));
    setPackagingUnits(prev => prev.map((item, i) => (i === idx ? { ...item, cost_price: safeVal } : item)));
  };

  const handleUpdateUnitSellPrice = (idx: number, val: number) => {
    const safeVal = Number.isFinite(val) && val >= 0 ? val : 0;
    if (idx === largestUnitIndex) {
      setPackagingUnits(prev => {
        const updated = prev.map((item, i) => (i === idx ? { ...item, price: safeVal } : item));
        return deriveTierPricesFromLargest(updated, getLargestUnitIndex(updated), manualCostOverrides, manualPriceOverrides);
      });
      return;
    }
    setManualPriceOverrides(prev => new Set(prev).add(idx));
    setPackagingUnits(prev => prev.map((item, i) => (i === idx ? { ...item, price: safeVal } : item)));
  };

  const handleUpdateUnitMultiplier = (idx: number, val: number) => {
    const safeMult = Number.isFinite(val) && val >= 1 ? val : 1;
    setPackagingUnits(prev => {
      const updated = prev.map((item, i) => (i === idx ? { ...item, multiplier_to_base: safeMult } : item));
      return deriveTierPricesFromLargest(updated, getLargestUnitIndex(updated), manualCostOverrides, manualPriceOverrides);
    });
  };

  const handleResetAutoPricing = () => {
    const empty = new Set<number>();
    setManualCostOverrides(empty);
    setManualPriceOverrides(empty);
    setPackagingUnits(prev => deriveTierPricesFromLargest(prev, getLargestUnitIndex(prev), empty, empty));
  };

  const handleSetDefaultSelling = (index: number) => {
    setPackagingUnits(prev => prev.map((u, i) => ({
      ...u,
      is_default_selling: i === index,
    })));
  };

  const syncMedicineStockBatch = async (
    storeId: string,
    medicineId: string,
    targetBaseStock: number,
    baseCostPerUnit: number,
    isEdit: boolean
  ) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const effectiveBatchNumber = batchNumber.trim() || generateOpeningBatchNumber();
    const effectiveExpiry = batchExpiryDate || getDefaultBatchExpiryDate();

    if (!isEdit) {
      if (targetBaseStock <= 0) return;
      const { error } = await api.from('pharmacy_batches').insert({
        store_id: storeId,
        medicine_id: medicineId,
        batch_number: effectiveBatchNumber,
        expiry_date: effectiveExpiry,
        manufacturing_date: todayStr,
        initial_quantity_base: targetBaseStock,
        current_stock_base: targetBaseStock,
        cost_per_base_unit: baseCostPerUnit,
        status: 'active',
        notes: 'Initial opening stock from Drug Catalog',
      });
      if (error) throw error;
      return;
    }

    const activeBatches = batches
      .filter(b => b.medicine_id === medicineId && b.status === 'active')
      .sort((a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime());

    const delta = Number((targetBaseStock - initialEditingBaseStock).toFixed(3));

    if (activeBatches.length === 0) {
      if (targetBaseStock <= 0) return;
      const { error } = await api.from('pharmacy_batches').insert({
        store_id: storeId,
        medicine_id: medicineId,
        batch_number: effectiveBatchNumber,
        expiry_date: effectiveExpiry,
        manufacturing_date: todayStr,
        initial_quantity_base: targetBaseStock,
        current_stock_base: targetBaseStock,
        cost_per_base_unit: baseCostPerUnit,
        status: 'active',
        notes: 'Opening stock added from Drug Catalog edit',
      });
      if (error) throw error;
      return;
    }

    if (activeBatches.length === 1) {
      const single = activeBatches[0];
      const existingExpiry = formatExpiryForInput(single.expiry_date);
      const batchMetaChanged =
        effectiveBatchNumber !== single.batch_number ||
        effectiveExpiry !== existingExpiry;

      if (delta === 0 && !batchMetaChanged) return;

      if (delta > 0 && calculateDaysUntilExpiry(effectiveExpiry) <= 0) {
        const { error } = await api.from('pharmacy_batches').insert({
          store_id: storeId,
          medicine_id: medicineId,
          batch_number: generateOpeningBatchNumber(),
          expiry_date: getDefaultBatchExpiryDate(),
          manufacturing_date: todayStr,
          initial_quantity_base: delta,
          current_stock_base: delta,
          cost_per_base_unit: baseCostPerUnit,
          status: 'active',
          notes: 'Stock adjustment from Drug Catalog edit',
        });
        if (error) throw error;
        return;
      }

      const nextStatus = targetBaseStock > 0 ? 'active' : 'depleted';
      const { error } = await api
        .from('pharmacy_batches')
        .update({
          batch_number: effectiveBatchNumber,
          expiry_date: effectiveExpiry,
          initial_quantity_base: Math.max(Number(single.initial_quantity_base) || 0, targetBaseStock),
          current_stock_base: targetBaseStock,
          status: nextStatus,
        })
        .eq('id', single.id);
      if (error) throw error;
      return;
    }

    if (delta === 0) return;

    if (delta > 0) {
      const { error } = await api.from('pharmacy_batches').insert({
        store_id: storeId,
        medicine_id: medicineId,
        batch_number: effectiveBatchNumber,
        expiry_date: effectiveExpiry,
        manufacturing_date: todayStr,
        initial_quantity_base: delta,
        current_stock_base: delta,
        cost_per_base_unit: baseCostPerUnit,
        status: 'active',
        notes: 'Direct stock adjustment from Drug Catalog',
      });
      if (error) throw error;
      return;
    }

    let remainingToDeduct = Math.abs(delta);
    for (const batch of activeBatches) {
      if (remainingToDeduct <= 0) break;
      const currentQty = Number(batch.current_stock_base) || 0;
      if (currentQty <= 0) continue;

      const deduct = Math.min(currentQty, remainingToDeduct);
      const nextQty = Number((currentQty - deduct).toFixed(3));
      const { error } = await api
        .from('pharmacy_batches')
        .update({
          current_stock_base: nextQty,
          status: nextQty <= 0 ? 'depleted' : 'active',
        })
        .eq('id', batch.id);
      if (error) throw error;
      remainingToDeduct = Number((remainingToDeduct - deduct).toFixed(3));
    }
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id) return;
    if (!brandName.trim() || !genericName.trim()) {
      toast.error('Both Brand Name and Generic Name are required.');
      return;
    }

    const baseUnit = packagingUnits.find(u => u.is_base_unit);
    if (!baseUnit) {
      toast.error('Please designate one unit as the Base Unit (the smallest indivisible dispensing unit).');
      return;
    }

    const parsedQty = parseFloat(stockQuantity || '0');
    if (stockQuantity.trim() !== '' && (!Number.isFinite(parsedQty) || parsedQty < 0)) {
      toast.error('Stock quantity must be 0 or greater.');
      return;
    }

    const targetBaseStock = calculateBaseStock(stockQuantity, selectedStockUnit);
    const baseCostPerUnit = computeBaseCostPerUnit(packagingUnits, baseUnit, manualCostOverrides);

    try {
      const medPayload = {
        store_id: currentStore.id,
        brand_name: brandName.trim(),
        generic_name: genericName.trim(),
        barcode: barcode.trim() || null,
        sku: sku.trim() || null,
        category,
        dosage_form: dosageForm,
        strength: strength.trim(),
        manufacturer: manufacturer.trim() || null,
        requires_prescription: requiresPrescription,
        is_controlled: isControlled,
        is_high_alert: isHighAlert,
        reorder_level: parseFloat(reorderLevel) || 10,
        storage_conditions: storageConditions,
        description: description.trim() || null,
        is_active: true,
      };

      let medicineId: string;

      if (editingMedicine) {
        medicineId = editingMedicine.id;
        const { error } = await api.from('pharmacy_medicines').update(medPayload).eq('id', medicineId);
        if (error) throw error;
      } else {
        const { data, error } = await api.from('pharmacy_medicines').insert(medPayload).select().single();
        if (error) throw error;
        medicineId = data.id;
      }

      // Upsert packaging units
      for (const u of packagingUnits) {
        if (!u.unit_name.trim()) continue;
        const unitPayload = {
          store_id: currentStore.id,
          medicine_id: medicineId,
          unit_name: u.unit_name.trim(),
          is_base_unit: u.is_base_unit,
          multiplier_to_base: u.is_base_unit ? 1 : (Math.max(1, Number(u.multiplier_to_base) || 1)),
          price: Number(u.price) || 0,
          cost_price: Number(u.cost_price) || 0,
          barcode: u.barcode?.trim() || null,
          is_default_selling: u.is_default_selling,
        };

        if (u.id) {
          const { error: unitErr } = await api.from('pharmacy_units').update(unitPayload).eq('id', u.id);
          if (unitErr) throw unitErr;
        } else {
          const { error: unitErr } = await api.from('pharmacy_units').insert(unitPayload);
          if (unitErr) throw unitErr;
        }
      }

      await syncMedicineStockBatch(
        currentStore.id,
        medicineId,
        targetBaseStock,
        baseCostPerUnit,
        Boolean(editingMedicine)
      );

      // Heal any existing batches for this medicine that are missing cost_per_base_unit
      if (baseCostPerUnit > 0) {
        const zeroCostBatches = batches.filter(
          b => b.medicine_id === medicineId && Number(b.cost_per_base_unit || 0) <= 0
        );
        for (const zb of zeroCostBatches) {
          await api.from('pharmacy_batches').update({ cost_per_base_unit: baseCostPerUnit }).eq('id', zb.id);
        }
      }

      toast.success(editingMedicine ? 'Medicine & stock updated successfully!' : 'Medicine created with opening stock!');
      setShowModal(false);
      await loadData();
      refreshData?.().catch(() => {});
    } catch (err: any) {
      toast.error('Failed to save medicine: ' + (err.message || 'Error'));
    }
  };

  const handleDeleteMedicine = async (med: PharmacyMedicine) => {
    if (!confirm(`Are you sure you want to delete "${med.brand_name}"?`)) return;
    try {
      const { error } = await api.from('pharmacy_medicines').delete().eq('id', med.id);
      if (error) throw error;
      toast.success('Medicine removed');
      loadData();
    } catch (err: any) {
      toast.error('Failed to delete medicine');
    }
  };

  const getSellableBaseStock = (medId: string): number => {
    return batches
      .filter(b => b.medicine_id === medId && b.status === 'active' && b.current_stock_base > 0 && calculateDaysUntilExpiry(b.expiry_date) > 0)
      .reduce((acc, b) => acc + (Number(b.current_stock_base) || 0), 0);
  };

  const lowStockCount = useMemo(() => {
    return medicines.filter((m) => {
      const stock = getSellableBaseStock(m.id);
      const threshold = Math.max(1, Number(m.reorder_level ?? 10));
      return stock <= threshold;
    }).length;
  }, [medicines, batches]);

  // Filtered List
  const filteredMedicines = useMemo(() => {
    return medicines.filter((m) => {
      const matchesSearch =
        m.brand_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.generic_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.barcode && m.barcode.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (m.strength && m.strength.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesCategory = categoryFilter === 'all' || m.category === categoryFilter;
      const stock = getSellableBaseStock(m.id);
      const threshold = Math.max(1, Number(m.reorder_level ?? 10));
      const matchesLowStock = !lowStockOnly || stock <= threshold;
      return matchesSearch && matchesCategory && matchesLowStock;
    });
  }, [medicines, batches, searchTerm, categoryFilter, lowStockOnly]);

  return (
    <div className="min-h-screen bg-background pb-16">
      <PageHeader
        title="Drug Catalog & Multi-Unit Packaging"
        rightAction={
          canWriteCatalog ? (
            <div className="flex items-center gap-2">
              <button
                onClick={openNewModal}
                className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-emerald-700 transition-colors"
              >
                <Plus size={16} />
                <span>Add Medicine</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="p-6 md:px-8 max-w-7xl mx-auto space-y-6 mt-4">
        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <input
              type="text"
              placeholder="Search by Brand, Generic name, or Barcode..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 h-11 rounded-xl border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
            />
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setLowStockOnly(prev => !prev)}
              className={`px-3.5 h-11 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all shadow-sm ${
                lowStockOnly
                  ? 'bg-amber-600 text-white border-amber-600'
                  : lowStockCount > 0
                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/20'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              <AlertTriangle size={14} />
              <span>Low Stock ({lowStockCount})</span>
            </button>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3.5 h-11 rounded-xl border border-input bg-card text-sm text-foreground font-semibold shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">All Categories</option>
              {COMMON_CATEGORIES.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <button
              onClick={loadData}
              className="p-2.5 h-11 w-11 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shadow-sm"
              title="Refresh"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {lowStockOnly && (
          <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold">
              <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Showing Low Stock medicines only (available stock at or below each medicine&apos;s Low Stock Alert Level).</span>
            </div>
            <button
              type="button"
              onClick={() => setLowStockOnly(false)}
              className="px-3 py-1 rounded-lg bg-background border border-border font-bold text-foreground hover:bg-muted shrink-0"
            >
              Show All Medicines
            </button>
          </div>
        )}

        {/* Medicines Table */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs uppercase font-bold border-b border-border">
                <tr>
                  <th className="py-3 px-4">Brand / Generic Name</th>
                  <th className="py-3 px-4">Dosage & Strength</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Packaging & Units</th>
                  <th className="py-3 px-4">Current Stock</th>
                  <th className="py-3 px-4">Rx Required</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredMedicines.map((med) => {
                  const medUnits = units.filter(u => u.medicine_id === med.id);
                  const totalBaseStock = getSellableBaseStock(med.id);
                  const stockDisplay = formatMultiUnitStock(totalBaseStock, medUnits);
                  const threshold = Math.max(1, Number(med.reorder_level ?? 10));
                  const isLow = totalBaseStock <= threshold;

                  return (
                    <tr key={med.id} className={`transition-colors ${isLow ? 'bg-amber-500/5 hover:bg-amber-500/10' : 'hover:bg-muted/20'}`}>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isLow ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
                            <Pill size={18} />
                          </div>
                          <div>
                            <p className="font-bold text-foreground text-sm flex items-center gap-1.5 flex-wrap">
                              <span>{med.brand_name}</span>
                              {totalBaseStock === 0 ? (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                  Out of Stock
                                </span>
                              ) : isLow ? (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                                  Low Stock
                                </span>
                              ) : null}
                              {med.barcode && (
                                <span className="font-mono text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                  {med.barcode}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground italic">{med.generic_name}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-foreground">{med.strength || '—'}</span>
                        <p className="text-xs text-muted-foreground">{med.dosage_form || 'Tablet'}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-muted-foreground">
                        {med.category || 'General'}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1">
                          {medUnits.map((u) => (
                            <span
                              key={u.id}
                              className={`text-[11px] px-2 py-0.5 rounded-lg border font-bold ${
                                u.is_base_unit
                                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30'
                                  : 'bg-muted text-foreground border-border'
                              }`}
                            >
                              {u.unit_name} ({formatCurrency(u.price)})
                            </span>
                          ))}
                          {medUnits.length === 0 && <span className="text-xs text-muted-foreground">1 Unit default</span>}
                        </div>
                        {(() => {
                          const defUnit = medUnits.find(u => u.is_default_selling) || medUnits.find(u => u.is_base_unit) || medUnits[0];
                          const medBatchCost = Number(batches.find(b => b.medicine_id === med.id && Number(b.cost_per_base_unit || 0) > 0)?.cost_per_base_unit || 0);
                          const unitCost = defUnit && Number(defUnit.cost_price || 0) > 0
                            ? Number(defUnit.cost_price)
                            : (defUnit && medBatchCost > 0 ? Number((medBatchCost * Math.max(1, Number(defUnit.multiplier_to_base) || 1)).toFixed(2)) : 0);
                          return unitCost > 0 ? (
                            <p className="text-[10px] text-muted-foreground mt-1">
                              Cost ({defUnit?.unit_name}): <span className="font-semibold text-foreground">{formatCurrency(unitCost)}</span>
                            </p>
                          ) : (
                            <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mt-1">
                              Cost price not set
                            </p>
                          );
                        })()}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className={`font-black text-sm ${totalBaseStock === 0 ? 'text-rose-500' : isLow ? 'text-amber-500' : 'text-foreground'}`}>
                          {stockDisplay}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono">
                          {totalBaseStock} base units &bull; Alert &le; {threshold}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        {med.requires_prescription ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                            Rx Required
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            OTC
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {canWriteCatalog ? (
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openEditModal(med)}
                              className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                              title="Edit Medicine & Units"
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              onClick={() => handleDeleteMedicine(med)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-500 transition-colors"
                              title="Delete Medicine"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-medium text-muted-foreground">View only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {filteredMedicines.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground">
                      <Pill size={32} className="mx-auto mb-2 opacity-40" />
                      <p className="font-bold text-sm">No medicines found</p>
                      <p className="text-xs mt-1">Add your first medicine or adjust your search filter.</p>
                      {canWriteCatalog && (
                        <button
                          onClick={openNewModal}
                          className="mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm inline-flex items-center gap-1.5"
                        >
                          <Plus size={14} />
                          <span>Add New Medicine</span>
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Medicine Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-6 my-auto max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Pill size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-foreground">
                    {editingMedicine ? 'Edit Drug Details' : 'Add New Medicine'}
                  </h3>
                  <p className="text-xs text-muted-foreground">International Dual-Naming & Multi-Unit Packaging</p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveMedicine} className="space-y-6">
              {/* Dual-Naming Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground capitalize">
                    Brand Name <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Amoxil 500mg, Panadol, Augmentin"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="w-full px-4 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                  />
                  <p className="text-[10px] text-muted-foreground">Proprietary / trade name on box</p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground capitalize">
                    Generic / Active Ingredient <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Amoxicillin, Paracetamol, Ibuprofen"
                    value={genericName}
                    onChange={(e) => setGenericName(e.target.value)}
                    className="w-full px-4 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                  />
                  <p className="text-[10px] text-muted-foreground">Active pharmaceutical molecule</p>
                </div>
              </div>

              {/* Formulation details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Dosage Form</label>
                  <select
                    value={dosageForm}
                    onChange={(e) => setDosageForm(e.target.value)}
                    className="w-full px-3 h-11 rounded-xl border border-input bg-background text-sm text-foreground font-semibold shadow-sm focus:outline-none"
                  >
                    {COMMON_DOSAGE_FORMS.map(df => (
                      <option key={df} value={df}>{df}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Strength</label>
                  <input
                    type="text"
                    placeholder="e.g. 500mg, 10mg/5ml"
                    value={strength}
                    onChange={(e) => setStrength(e.target.value)}
                    className="w-full px-4 h-11 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 h-11 rounded-xl border border-input bg-background text-sm text-foreground font-semibold shadow-sm focus:outline-none"
                  >
                    {COMMON_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Barcode & Rx Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Barcode / SKU</label>
                  <input
                    type="text"
                    placeholder="Scannable barcode"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="w-full px-4 h-11 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Low Stock Alert Level (Reorder Threshold)</label>
                  <input
                    type="number"
                    min="1"
                    value={reorderLevel}
                    onChange={(e) => setReorderLevel(e.target.value)}
                    className="w-full px-4 h-11 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none"
                  />
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Alerts you when available stock drops to or below this level.
                  </p>
                </div>

                <div className="space-y-1.5 flex flex-col justify-end gap-1.5">
                  <label className="p-2.5 rounded-xl border border-input bg-background flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-bold text-foreground">Requires Rx</span>
                    <input
                      type="checkbox"
                      checked={requiresPrescription}
                      onChange={(e) => setRequiresPrescription(e.target.checked)}
                      className="h-4 w-4 rounded text-primary focus:ring-primary"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="p-2 rounded-xl border border-input bg-background flex items-center justify-between cursor-pointer">
                      <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">Controlled</span>
                      <input
                        type="checkbox"
                        checked={isControlled}
                        onChange={(e) => setIsControlled(e.target.checked)}
                        className="h-3.5 w-3.5 rounded text-rose-600"
                      />
                    </label>
                    <label className="p-2 rounded-xl border border-input bg-background flex items-center justify-between cursor-pointer">
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">High-Alert</span>
                      <input
                        type="checkbox"
                        checked={isHighAlert}
                        onChange={(e) => setIsHighAlert(e.target.checked)}
                        className="h-3.5 w-3.5 rounded text-amber-600"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Multi-Unit Packaging Rules */}
              <div className="p-4 rounded-2xl border border-border bg-muted/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-black text-foreground flex items-center gap-1.5">
                      <Layers size={16} className="text-primary" />
                      <span>Packaging Hierarchy & Selling Units</span>
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      Define packaging tiers (e.g. 1 Box = 10 Strips = 100 Tablets) with distinct sell prices.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddUnitRow}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:opacity-90 transition-opacity flex items-center gap-1"
                  >
                    <Plus size={12} />
                    <span>Add Unit</span>
                  </button>
                </div>

                {largestUnit && (
                  <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-foreground">
                          Largest Unit Pricing: {largestUnit.unit_name || 'Largest Tier'} (×{Math.max(1, Number(largestUnit.multiplier_to_base) || 1)} {baseUnitDraft?.unit_name || 'base'})
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Enter the largest unit&apos;s cost &amp; sell price to auto-divide across smaller packaging tiers.
                        </p>
                      </div>
                      {(manualCostOverrides.size > 0 || manualPriceOverrides.size > 0) && (
                        <button
                          type="button"
                          onClick={handleResetAutoPricing}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-background border border-border text-foreground hover:bg-muted transition-colors"
                        >
                          Re-sync All Tiers
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">
                          {largestUnit.unit_name || 'Largest Unit'} Cost Price
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={largestUnit.cost_price}
                          onChange={(e) => handleUpdateUnitCost(largestUnitIndex, parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 h-9 rounded-lg border border-input bg-background text-xs font-bold text-foreground"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">
                          {largestUnit.unit_name || 'Largest Unit'} Sell Price
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={largestUnit.price}
                          onChange={(e) => handleUpdateUnitSellPrice(largestUnitIndex, parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 h-9 rounded-lg border border-input bg-background text-xs font-bold text-foreground"
                        />
                      </div>
                    </div>

                    {packagingUnits.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                        <span className="font-bold text-muted-foreground">Derived:</span>
                        {packagingUnits.map((tier, tIdx) => {
                          if (tIdx === largestUnitIndex) return null;
                          const isManual = manualCostOverrides.has(tIdx) || manualPriceOverrides.has(tIdx);
                          return (
                            <span
                              key={tIdx}
                              className="px-2 py-0.5 rounded-md bg-background border border-border text-foreground font-medium"
                            >
                              {tier.unit_name || `Tier ${tIdx + 1}`} (×{Math.max(1, Number(tier.multiplier_to_base) || 1)}): Cost {formatCurrency(Number(tier.cost_price) || 0)} · Sell {formatCurrency(Number(tier.price) || 0)}
                              {isManual ? ' (Manual)' : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2 mt-2">
                  {packagingUnits.map((u, idx) => {
                    const isLargest = idx === largestUnitIndex;
                    const isManualCost = !isLargest && manualCostOverrides.has(idx);
                    const isManualPrice = !isLargest && manualPriceOverrides.has(idx);
                    return (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-card border border-border flex flex-col sm:flex-row items-start sm:items-center gap-3 text-xs"
                    >
                      <div className="w-full sm:w-28 space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                          <span>Unit Name</span>
                          {isLargest && (
                            <span className="px-1.5 py-0.2 rounded bg-primary/15 text-primary text-[9px] font-black">
                              LARGEST
                            </span>
                          )}
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Box, Strip, Tab"
                          value={u.unit_name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPackagingUnits(prev => prev.map((item, i) => i === idx ? { ...item, unit_name: val } : item));
                          }}
                          className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground"
                        />
                      </div>

                      <div className="w-full sm:w-32 space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">Multiplier (in Base Units)</label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          disabled={u.is_base_unit}
                          value={u.multiplier_to_base}
                          onChange={(e) => handleUpdateUnitMultiplier(idx, parseFloat(e.target.value) || 1)}
                          className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground disabled:opacity-50"
                        />
                      </div>

                      <div className="w-full sm:w-24 space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center justify-between gap-1">
                          <span>Cost Price</span>
                          {!isLargest && (
                            <span className={`text-[9px] font-bold ${isManualCost ? 'text-amber-600' : 'text-emerald-600'}`}>
                              {isManualCost ? 'Manual' : 'Auto'}
                            </span>
                          )}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={u.cost_price}
                          onChange={(e) => handleUpdateUnitCost(idx, parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground"
                        />
                      </div>

                      <div className="w-full sm:w-24 space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center justify-between gap-1">
                          <span>Sell Price</span>
                          {!isLargest && (
                            <span className={`text-[9px] font-bold ${isManualPrice ? 'text-amber-600' : 'text-emerald-600'}`}>
                              {isManualPrice ? 'Manual' : 'Auto'}
                            </span>
                          )}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={u.price}
                          onChange={(e) => handleUpdateUnitSellPrice(idx, parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground"
                        />
                      </div>

                      <div className="flex items-center gap-2 pt-4 sm:pt-0">
                        <button
                          type="button"
                          onClick={() => handleSetBaseUnit(idx)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                            u.is_base_unit
                              ? 'bg-blue-500 text-white border-blue-500'
                              : 'bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                          title="Smallest indivisible dispensing unit"
                        >
                          {u.is_base_unit ? 'Base Unit ✓' : 'Set as Base'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetDefaultSelling(idx)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                            u.is_default_selling
                              ? 'bg-emerald-500 text-white border-emerald-500'
                              : 'bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                          title="Default unit loaded in POS register"
                        >
                          {u.is_default_selling ? 'Default POS ✓' : 'Set Default'}
                        </button>

                        {!u.is_base_unit && (
                          <button
                            type="button"
                            onClick={() => handleRemoveUnitRow(idx)}
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10"
                            title="Remove unit tier"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>

              {/* Initial Stock & Direct Batch Adjustment */}
              <div className="p-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-black text-foreground flex items-center gap-1.5">
                      <Package size={16} className="text-emerald-600 dark:text-emerald-400" />
                      <span>
                        {editingMedicine ? 'Current Stock & Batch Adjustment' : 'Initial Stock Quantity (Opening Batch)'}
                      </span>
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      {editingMedicine
                        ? 'Directly adjust stock quantity; base units, active batches, and packaging tier totals recalculate automatically.'
                        : 'Set opening stock so an active FEFO batch is created immediately instead of defaulting to 0.'}
                    </p>
                  </div>
                  {editingMedicine && previewBaseStock !== initialEditingBaseStock && (
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold self-start sm:self-center shrink-0 ${
                        previewBaseStock > initialEditingBaseStock
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                      }`}
                    >
                      {previewBaseStock > initialEditingBaseStock ? '+' : ''}
                      {Number((previewBaseStock - initialEditingBaseStock).toFixed(3))} Base Units
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">
                      {editingMedicine ? 'Current Stock Qty' : 'Initial Stock Qty'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={stockQuantity}
                      onChange={(e) => setStockQuantity(e.target.value)}
                      className="w-full px-3 h-10 rounded-xl border border-input bg-background font-bold text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Stock Unit</label>
                    <select
                      value={safeStockUnitIdx}
                      onChange={(e) => {
                        const nextIdx = Number(e.target.value);
                        const nextUnit = packagingUnits[nextIdx];
                        const nextMult = Math.max(1, Number(nextUnit?.multiplier_to_base) || 1);
                        const currentBase = calculateBaseStock(stockQuantity, selectedStockUnit);
                        setStockEntryUnitIndex(nextIdx);
                        setStockQuantity(
                          currentBase > 0 ? String(Number((currentBase / nextMult).toFixed(3))) : '0'
                        );
                      }}
                      className="w-full px-3 h-10 rounded-xl border border-input bg-background text-xs font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      {packagingUnits.map((u, i) => (
                        <option key={i} value={i}>
                          {u.unit_name || `Unit ${i + 1}`} ({u.is_base_unit ? 'Base ×1' : `×${u.multiplier_to_base}`})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Batch / Lot #</label>
                    <input
                      type="text"
                      placeholder="INIT-2026-..."
                      value={batchNumber}
                      onChange={(e) => setBatchNumber(e.target.value)}
                      className="w-full px-3 h-10 rounded-xl border border-input bg-background font-mono font-bold text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
                      <Calendar size={10} />
                      <span>Expiry Date</span>
                    </label>
                    <input
                      type="date"
                      value={batchExpiryDate}
                      onChange={(e) => setBatchExpiryDate(e.target.value)}
                      className="w-full px-3 h-10 rounded-xl border border-input bg-background font-semibold text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>

                {editingActiveBatchCount > 1 && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                    {editingActiveBatchCount} active FEFO batches exist. Stock increases add a new batch; decreases deduct sequentially in FEFO order.
                  </p>
                )}

                <div className="p-3 rounded-xl bg-card border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-muted-foreground font-semibold">Calculated Total: </span>
                    <span className="font-black text-foreground">
                      {formatMultiUnitStock(previewBaseStock, packagingUnits as PharmacyUnit[])}
                    </span>
                    <span className="ml-2 font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                      ({previewBaseStock} {packagingUnits.find(u => u.is_base_unit)?.unit_name || 'Base Units'})
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[...packagingUnits]
                      .filter(u => u.unit_name.trim())
                      .sort((a, b) => (Number(b.multiplier_to_base) || 1) - (Number(a.multiplier_to_base) || 1))
                      .map((u, idx) => {
                        const mult = Math.max(1, Number(u.multiplier_to_base) || 1);
                        const tierQty = Number((previewBaseStock / mult).toFixed(2));
                        return (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded-md bg-muted border border-border text-[11px] font-bold text-foreground"
                          >
                            {tierQty} {u.unit_name}
                          </span>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold bg-muted text-foreground hover:bg-muted/80 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-md"
                >
                  {editingMedicine ? 'Update Medicine' : 'Save Medicine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

