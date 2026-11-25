import { useState, useEffect, useMemo, useRef } from 'react';
import { router, usePage } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import { mapAccountToPaymentMethod } from '@/lib/accounting';
import PageHeader from '@/components/PageHeader';
import {
  ShoppingCart, Search, Plus, Minus, Trash2, Check, ArrowRight,
  FileText, Pill, Layers, Clock, AlertTriangle, User, DollarSign,
  Printer, CheckCircle2, RefreshCw, X, ShieldAlert, Sparkles
} from 'lucide-react';
import {
  PharmacyMedicine, PharmacyUnit, PharmacyBatch, Prescription, PrescriptionItem,
  calculateDaysUntilExpiry, getExpiryBadge, allocateBatchesFefo, formatMultiUnitStock
} from '@/lib/pharmacy';
import { toast } from 'sonner';

interface CartItem {
  medicine: PharmacyMedicine;
  unit: PharmacyUnit;
  quantity: number;
  availableUnits: PharmacyUnit[];
  allocations: { batch: PharmacyBatch; deductBaseQty: number }[];
  warning?: string;
  directions?: string;
}

interface RegisteredPersonOption {
  key: string;
  source: 'patient' | 'customer';
  patientId: string | null;
  customerId: string | null;
  name: string;
  phone: string;
}

function getMatchingAccountId(method: string, accounts: any[]): string {
  if (!accounts || accounts.length === 0) return '';
  const m = (method || '').toLowerCase();
  if (m.includes('cash') || m.includes('credit')) {
    const matched = accounts.find((a: any) =>
      a.account_type === 'Cash' || a.account_name?.toLowerCase().includes('cash')
    );
    if (matched) return matched.id;
  }
  return accounts[0]?.id || '';
}

function normalizeDateOnly(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const clean = String(rawDate).split('T')[0].split(' ')[0];
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
}

export default function PharmacyPosPage() {
  const { currentStore, formatCurrency, user, refreshData, customers } = useApp();
  const { url } = usePage();
  const navigate = (url: string) => router.visit(url);

  // Read ?rxId from URL if navigated from prescription queue
  const searchParams = new URLSearchParams(url.includes('?') ? url.split('?')[1] : '');
  const rxIdParam = searchParams.get('rxId');

  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [units, setUnits] = useState<PharmacyUnit[]>([]);
  const [batches, setBatches] = useState<PharmacyBatch[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [prescriptionItems, setPrescriptionItems] = useState<PrescriptionItem[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedPersonKey, setSelectedPersonKey] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [patientName, setPatientName] = useState('Walk-in Patient');
  const [doctorName, setDoctorName] = useState('');
  const [activePrescriptionId, setActivePrescriptionId] = useState<string | null>(null);

  // Quick Patient Registration
  const [showNewPatientForm, setShowNewPatientForm] = useState(false);
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');
  const [savingNewPatient, setSavingNewPatient] = useState(false);

  // Financials & Payment
  const [discountAmount, setDiscountAmount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'credit'>('cash');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [dispenseNotes, setDispenseNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Receipt & Prescription Drawers
  const [showRxDrawer, setShowRxDrawer] = useState(false);
  const [completedSale, setCompletedSale] = useState<any | null>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const loadData = async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [medRes, unitRes, batchRes, rxRes, rxItemRes, ptRes, accRes] = await Promise.all([
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id).eq('is_active', true),
        api.from('pharmacy_units').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_batches').select('*').eq('store_id', currentStore.id),
        api.from('prescriptions').select('*').eq('store_id', currentStore.id).eq('status', 'pending'),
        api.from('prescription_items').select('*'),
        api.from('patients').select('*').eq('store_id', currentStore.id),
        api.from('payment_accounts').select('*').eq('store_id', currentStore.id),
      ]);

      if (medRes.data) setMedicines(medRes.data);
      if (unitRes.data) setUnits(unitRes.data);
      if (batchRes.data) setBatches(batchRes.data);
      if (rxRes.data) setPrescriptions(rxRes.data);
      if (rxItemRes.data) setPrescriptionItems(rxItemRes.data);
      if (ptRes.data) setPatients(ptRes.data);
      if (accRes.data) {
        const activeAccs = accRes.data.filter((a: any) => a.is_active !== false);
        const list = activeAccs.length > 0 ? activeAccs : accRes.data;
        setPaymentAccounts(list);
        if (list.length > 0) {
          setPaymentAccountId((prevId) => prevId || getMatchingAccountId(paymentMethod, list) || list[0].id);
        }
      }
    } catch (err) {
      console.error('[Pharmacy POS] Failed to load store data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentStore?.id]);

  const [activeRxMeta, setActiveRxMeta] = useState<{ rxNumber?: string; diagnosis?: string } | null>(null);

  // Load prescription from URL parameter if passed
  useEffect(() => {
    if (!loading && rxIdParam && prescriptions.length > 0 && activePrescriptionId !== rxIdParam) {
      const rx = prescriptions.find(p => p.id === rxIdParam);
      if (rx) {
        loadPrescriptionIntoCart(rx);
      }
    }
  }, [loading, rxIdParam, prescriptions, medicines, activePrescriptionId]);

  // FEFO allocation helper for a medicine & quantity in base units
  const calculateFefoForMedicine = (medId: string, baseQtyRequired: number) => {
    const medBatches = batches.filter(b => b.medicine_id === medId);
    return allocateBatchesFefo(medBatches, baseQtyRequired);
  };

  const handleAddToCart = (med: PharmacyMedicine, preferredUnit?: PharmacyUnit) => {
    const medUnits = units.filter(u => u.medicine_id === med.id);
    const unitToUse = preferredUnit || medUnits.find(u => u.is_default_selling) || medUnits.find(u => u.is_base_unit) || {
      id: 'default',
      store_id: currentStore?.id || '',
      medicine_id: med.id,
      unit_name: med.dosage_form || 'Piece',
      is_base_unit: true,
      multiplier_to_base: 1,
      price: 1.0,
      is_default_selling: true,
    };

    setCart(prev => {
      const existingIdx = prev.findIndex(item => item.medicine.id === med.id && item.unit.id === unitToUse.id);

      if (existingIdx >= 0) {
        const updated = [...prev];
        const newQty = updated[existingIdx].quantity + 1;
        const baseNeeded = newQty * unitToUse.multiplier_to_base;
        const allocations = calculateFefoForMedicine(med.id, baseNeeded);

        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: newQty,
          allocations,
        };
        return updated;
      } else {
        const baseNeeded = 1 * unitToUse.multiplier_to_base;
        const allocations = calculateFefoForMedicine(med.id, baseNeeded);

        return [
          ...prev,
          {
            medicine: med,
            unit: unitToUse,
            quantity: 1,
            availableUnits: medUnits,
            allocations,
          }
        ];
      }
    });
  };

  const handleUpdateUnit = (index: number, newUnitId: string) => {
    const targetItem = cart[index];
    const newUnit = targetItem.availableUnits.find(u => u.id === newUnitId);
    if (!newUnit) return;

    const baseNeeded = targetItem.quantity * newUnit.multiplier_to_base;
    const allocations = calculateFefoForMedicine(targetItem.medicine.id, baseNeeded);

    setCart(prev => prev.map((item, i) => {
      if (i !== index) return item;
      return {
        ...item,
        unit: newUnit,
        allocations,
      };
    }));
  };

  const handleUpdateQuantity = (index: number, delta: number) => {
    setCart(prev => {
      const item = prev[index];
      const newQty = Math.max(1, item.quantity + delta);
      const baseNeeded = newQty * item.unit.multiplier_to_base;
      const allocations = calculateFefoForMedicine(item.medicine.id, baseNeeded);

      return prev.map((it, i) => i === index ? { ...it, quantity: newQty, allocations } : it);
    });
  };

  const handleSetQuantityDirect = (index: number, val: number) => {
    setCart(prev => {
      const item = prev[index];
      const newQty = Math.max(1, val);
      const baseNeeded = newQty * item.unit.multiplier_to_base;
      const allocations = calculateFefoForMedicine(item.medicine.id, baseNeeded);

      return prev.map((it, i) => i === index ? { ...it, quantity: newQty, allocations } : it);
    });
  };

  const handleRemoveFromCart = (index: number) => {
    setCart(prev => prev.filter((_, i) => i !== index));
  };

  const storeCustomers = useMemo(
    () => (customers || []).filter(c => c.store_id === currentStore?.id),
    [customers, currentStore?.id]
  );

  const registeredPeople = useMemo<RegisteredPersonOption[]>(() => {
    const list: RegisteredPersonOption[] = [];
    const matchedCustomerIds = new Set<string>();

    for (const p of patients || []) {
      const pName = String(p.full_name || p.name || '').trim();
      const pPhone = String(p.phone || '').trim();
      if (!pName) continue;

      const matchingCust = storeCustomers.find(c =>
        (pPhone && String(c.phone || '').trim() === pPhone) ||
        String(c.name || '').trim().toLowerCase() === pName.toLowerCase()
      );
      if (matchingCust) matchedCustomerIds.add(matchingCust.id);

      list.push({
        key: `patient:${p.id}`,
        source: 'patient',
        patientId: p.id,
        customerId: matchingCust?.id || null,
        name: pName,
        phone: pPhone,
      });
    }

    for (const c of storeCustomers) {
      if (matchedCustomerIds.has(c.id)) continue;
      const cName = String(c.name || '').trim();
      if (!cName) continue;
      list.push({
        key: `customer:${c.id}`,
        source: 'customer',
        patientId: null,
        customerId: c.id,
        name: cName,
        phone: String(c.phone || '').trim(),
      });
    }

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [patients, storeCustomers]);

  // Keep selectedPersonKey synced if selectedPatientId is set from an Rx before registeredPeople stabilizes
  useEffect(() => {
    if (selectedPatientId && !selectedPersonKey && registeredPeople.length > 0) {
      const matched = registeredPeople.find(p => p.patientId === selectedPatientId);
      if (matched) {
        setSelectedPersonKey(matched.key);
        setPatientName(matched.name);
      }
    }
  }, [selectedPatientId, selectedPersonKey, registeredPeople]);

  const selectedPerson = useMemo(
    () => registeredPeople.find(p => p.key === selectedPersonKey) || null,
    [registeredPeople, selectedPersonKey]
  );
  const isRegisteredPerson = Boolean(selectedPerson);

  useEffect(() => {
    if (!isRegisteredPerson && paymentMethod === 'credit') {
      setPaymentMethod('cash');
      setPaidAmount('');
    }
  }, [isRegisteredPerson, paymentMethod]);

  const handleSelectPerson = (personKey: string) => {
    setSelectedPersonKey(personKey);
    if (!personKey) {
      setSelectedPatientId('');
      setPatientName('Walk-in Patient');
      if (paymentMethod === 'credit') {
        setPaymentMethod('cash');
        setPaidAmount('');
      }
      return;
    }

    const found = registeredPeople.find(p => p.key === personKey);
    if (found) {
      setSelectedPatientId(found.patientId || '');
      setPatientName(found.name);
    }
  };

  const handleQuickRegisterPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id) return;
    const trimmedName = newPatientName.trim();
    const trimmedPhone = newPatientPhone.trim();
    if (!trimmedName) {
      toast.error('Patient full name is required.');
      return;
    }

    setSavingNewPatient(true);
    try {
      const code = `PAT-${Math.floor(1000 + Math.random() * 9000)}`;
      const { data: newPt, error: ptErr } = await api
        .from('patients')
        .insert({
          store_id: currentStore.id,
          patient_code: code,
          full_name: trimmedName,
          phone: trimmedPhone || '',
        })
        .select()
        .single();
      if (ptErr) throw ptErr;

      let linkedCustomerId: string | null = null;
      try {
        const { data: newCust } = await api
          .from('customers')
          .insert({
            store_id: currentStore.id,
            customer_code: `C-${Math.floor(1000 + Math.random() * 9000)}`,
            name: trimmedName,
            phone: trimmedPhone || '',
          })
          .select()
          .single();
        if (newCust?.id) linkedCustomerId = newCust.id;
      } catch {
        // Customer mirror creation is non-blocking
      }

      if (newPt) {
        setPatients(prev => [newPt, ...prev]);
        setSelectedPersonKey(`patient:${newPt.id}`);
        setSelectedPatientId(newPt.id);
        setPatientName(trimmedName);
      } else if (linkedCustomerId) {
        setSelectedPersonKey(`customer:${linkedCustomerId}`);
        setSelectedPatientId('');
        setPatientName(trimmedName);
      }

      setNewPatientName('');
      setNewPatientPhone('');
      setShowNewPatientForm(false);
      toast.success(`Registered patient "${trimmedName}"`);
      try { await refreshData(); } catch {}
    } catch (err: any) {
      toast.error('Failed to register patient: ' + (err?.message || 'Error'));
    } finally {
      setSavingNewPatient(false);
    }
  };

  // Load a full clinical prescription into the cart
  const loadPrescriptionIntoCart = (rx: Prescription) => {
    setActivePrescriptionId(rx.id);
    setActiveRxMeta({ rxNumber: rx.prescription_number, diagnosis: rx.diagnosis || '' });
    setPatientName(rx.patient_name);
    if (rx.patient_id) {
      setSelectedPatientId(rx.patient_id);
      const matched = registeredPeople.find(p => p.patientId === rx.patient_id);
      if (matched) setSelectedPersonKey(matched.key);
    } else {
      const byName = registeredPeople.find(p => p.name.toLowerCase() === String(rx.patient_name || '').trim().toLowerCase());
      if (byName) {
        setSelectedPersonKey(byName.key);
        setSelectedPatientId(byName.patientId || '');
      } else {
        setSelectedPersonKey('');
        setSelectedPatientId('');
      }
    }
    if (rx.doctor_name) setDoctorName(rx.doctor_name);

    const items = prescriptionItems.filter(i => i.prescription_id === rx.id);
    const newCartItems: CartItem[] = [];

    for (const rxItem of items) {
      let matchedMed = medicines.find(m => m.id === rxItem.medicine_id);
      if (!matchedMed) {
        matchedMed = medicines.find(m =>
          m.brand_name.toLowerCase() === rxItem.medicine_name.toLowerCase() ||
          m.generic_name.toLowerCase() === (rxItem.generic_name || '').toLowerCase()
        );
      }

      if (matchedMed) {
        const medUnits = units.filter(u => u.medicine_id === matchedMed.id);
        const matchedUnit = medUnits.find(u => u.unit_name.toLowerCase() === (rxItem.unit_name || '').toLowerCase())
          || medUnits.find(u => u.is_default_selling)
          || medUnits[0]
          || {
            id: 'default',
            store_id: currentStore?.id || '',
            medicine_id: matchedMed.id,
            unit_name: rxItem.unit_name || 'Unit',
            is_base_unit: true,
            multiplier_to_base: 1,
            price: 1.0,
            is_default_selling: true,
          };

        const qty = Number(rxItem.quantity) || 1;
        const baseNeeded = qty * matchedUnit.multiplier_to_base;
        const allocations = calculateFefoForMedicine(matchedMed.id, baseNeeded);

        newCartItems.push({
          medicine: matchedMed,
          unit: matchedUnit,
          quantity: qty,
          availableUnits: medUnits,
          allocations,
          directions: rxItem.instructions || `${rxItem.dosage || ''} ${rxItem.frequency || ''}`,
        });
      }
    }

    if (newCartItems.length > 0) {
      setCart(newCartItems);
      toast.success(`Loaded ${newCartItems.length} items from Prescription ${rx.prescription_number}!`);
    } else {
      toast.error('Could not auto-match prescription items with existing catalog medicines.');
    }

    setShowRxDrawer(false);
  };

  // Financial Computations
  const subtotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + (item.quantity * item.unit.price), 0);
  }, [cart]);

  const discount = Math.max(0, parseFloat(discountAmount) || 0);
  const netTotal = Math.max(0, Number((subtotal - discount).toFixed(2)));
  const rawCreditPaid = paidAmount.trim() === '' ? 0 : (parseFloat(paidAmount) || 0);
  const amountPaidEffective = paymentMethod === 'cash'
    ? netTotal
    : Math.max(0, Math.min(netTotal, Number(rawCreditPaid.toFixed(2))));
  const balanceRemaining = paymentMethod === 'cash'
    ? 0
    : Math.max(0, Number((netTotal - amountPaidEffective).toFixed(2)));

  // Dispense & Checkout
  const handleDispenseAndCheckout = async () => {
    if (!currentStore?.id) return;
    if (cart.length === 0) {
      toast.error('Dispensary cart is empty.');
      return;
    }
    if (paymentMethod === 'credit' && !isRegisteredPerson) {
      toast.error('Walk-in patients cannot take credit. Please select a registered patient or choose Cash.');
      setPaymentMethod('cash');
      setPaidAmount('');
      return;
    }
    if (paymentMethod === 'credit' && rawCreditPaid > netTotal) {
      toast.error('Amount paid now cannot exceed net total.');
      return;
    }

    setIsSubmitting(true);
    try {
      const invoiceNum = `DISP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const resolvedAccountId = amountPaidEffective > 0
        ? (paymentAccountId || getMatchingAccountId(paymentMethod, paymentAccounts) || paymentAccounts[0]?.id || null)
        : null;
      const selectedAcc = paymentAccounts.find((a: any) => a.id === resolvedAccountId) || null;
      const resolvedAccountMethod = mapAccountToPaymentMethod(selectedAcc);
      const effectivePatientName = selectedPerson ? selectedPerson.name : (patientName.trim() || 'Walk-in Patient');

      const salePayload = {
        store_id: currentStore.id,
        prescription_id: activePrescriptionId || null,
        patient_id: selectedPerson?.patientId || selectedPatientId || null,
        patient_name: effectivePatientName,
        invoice_number: invoiceNum,
        total_amount: subtotal,
        discount_amount: discount,
        net_amount: netTotal,
        paid_amount: amountPaidEffective,
        balance_amount: balanceRemaining,
        payment_status: balanceRemaining <= 0 ? 'paid' : amountPaidEffective > 0 ? 'partial' : 'unpaid',
        payment_method: paymentMethod === 'credit' ? 'credit' : resolvedAccountMethod,
        payment_account_id: resolvedAccountId,
        dispensed_by: user?.full_name || user?.name || 'Pharmacist',
        notes: dispenseNotes.trim() || null,
      };

      const { data: saleData, error: saleErr } = await api.from('pharmacy_sales').insert(salePayload).select().single();
      if (saleErr) throw saleErr;
      if (!saleData?.id) throw new Error('Failed to create dispensing invoice record.');

      const saleItemsToInsert: any[] = [];

      for (const item of cart) {
        const baseQtyNeeded = item.quantity * item.unit.multiplier_to_base;

        if (item.allocations.length > 0) {
          for (const alloc of item.allocations) {
            const allocQty = item.allocations.length > 1
              ? Number((alloc.deductBaseQty / Math.max(1, item.unit.multiplier_to_base || 1)).toFixed(3))
              : item.quantity;
            const allocTotal = Number((allocQty * item.unit.price).toFixed(2));

            saleItemsToInsert.push({
              pharmacy_sale_id: saleData.id,
              medicine_id: item.medicine.id,
              batch_id: alloc.batch.id,
              medicine_name: item.medicine.brand_name,
              generic_name: item.medicine.generic_name,
              batch_number: alloc.batch.batch_number,
              expiry_date: normalizeDateOnly(alloc.batch.expiry_date),
              unit_name: item.unit.unit_name,
              quantity: allocQty,
              multiplier_to_base: item.unit.multiplier_to_base,
              base_quantity_deducted: alloc.deductBaseQty,
              unit_price: item.unit.price,
              total_price: allocTotal,
            });

            // Decrement batch inventory in database / IndexedDB
            const updatedStock = Math.max(0, Number(alloc.batch.current_stock_base) - alloc.deductBaseQty);
            const { error: batchErr } = await api
              .from('pharmacy_batches')
              .update({
                current_stock_base: updatedStock,
                status: updatedStock <= 0 ? 'depleted' : alloc.batch.status,
              })
              .eq('id', alloc.batch.id);
            if (batchErr) throw batchErr;
          }
        } else {
          // No batch assigned (stockless dispensation)
          saleItemsToInsert.push({
            pharmacy_sale_id: saleData.id,
            medicine_id: item.medicine.id,
            batch_id: null,
            medicine_name: item.medicine.brand_name,
            generic_name: item.medicine.generic_name,
            batch_number: 'N/A',
            expiry_date: null,
            unit_name: item.unit.unit_name,
            quantity: item.quantity,
            multiplier_to_base: item.unit.multiplier_to_base,
            base_quantity_deducted: baseQtyNeeded,
            unit_price: item.unit.price,
            total_price: Number((item.quantity * item.unit.price).toFixed(2)),
          });
        }
      }

      if (saleItemsToInsert.length > 0) {
        const { error: saleItemsErr } = await api.from('pharmacy_sale_items').insert(saleItemsToInsert);
        if (saleItemsErr) throw saleItemsErr;
      }

      // Sync payment ledger record (backend also deduplicates so online + offline stay in sync)
      if (amountPaidEffective > 0) {
        try {
          const { error: payErr } = await api.from('payments').insert({
            store_id: currentStore.id,
            amount: amountPaidEffective,
            method: resolvedAccountMethod,
            payment_account_id: saleData?.payment_account_id || resolvedAccountId,
            payment_type: 'pharmacy_sale',
            direction: 'in',
            reference: invoiceNum,
            created_by: user?.id,
          });
          if (payErr) {
            console.warn('[Pharmacy POS] Payment ledger insert warning:', payErr);
          }
        } catch (payEx) {
          console.warn('[Pharmacy POS] Payment ledger sync skipped:', payEx);
        }
      }

      // Record remaining balance (Deyn) in customer_debts for Credit Record tracking
      if (paymentMethod === 'credit' && balanceRemaining > 0 && selectedPerson) {
        try {
          let resolvedCustomerId = selectedPerson.customerId;
          if (!resolvedCustomerId) {
            const { data: createdCust } = await api
              .from('customers')
              .insert({
                store_id: currentStore.id,
                customer_code: `C-${Math.floor(1000 + Math.random() * 9000)}`,
                name: selectedPerson.name,
                phone: selectedPerson.phone || '',
              })
              .select()
              .single();
            if (createdCust?.id) resolvedCustomerId = createdCust.id;
          }

          if (resolvedCustomerId) {
            await api.from('customer_debts').insert({
              store_id: currentStore.id,
              customer_id: resolvedCustomerId,
              customer_name: selectedPerson.name,
              sale_id: null,
              original_amount: balanceRemaining,
              balance_amount: balanceRemaining,
              status: 'open',
              notes: `Pharmacy Dispense #${invoiceNum}`,
            });
          }
        } catch (debtEx) {
          console.warn('[Pharmacy POS] Customer debt sync warning:', debtEx);
        }
      }

      // If tied to a prescription, mark it as dispensed!
      if (activePrescriptionId) {
        await api.from('prescriptions').update({
          status: 'dispensed',
          dispensed_at: new Date().toISOString(),
          dispensed_by: user?.full_name || user?.name || 'Pharmacist',
        }).eq('id', activePrescriptionId);
      }

      toast.success(`Dispensary Invoice ${invoiceNum} completed!`);

      // Set completed sale for print modal
      setCompletedSale({
        ...saleData,
        items: saleItemsToInsert,
        cartItems: cart,
        store: currentStore,
      });

      // Clear Cart & Reset to Walk-in + Cash defaults
      setCart([]);
      setActivePrescriptionId(null);
      setActiveRxMeta(null);
      setDoctorName('');
      setSelectedPersonKey('');
      setSelectedPatientId('');
      setPatientName('Walk-in Patient');
      setPaymentMethod('cash');
      setDiscountAmount('0');
      setPaidAmount('');
      setDispenseNotes('');
      await loadData();
      try { await refreshData(); } catch {}
    } catch (err: any) {
      toast.error('Dispensing checkout failed: ' + (err?.message || 'Error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter Medicines Catalog
  const filteredCatalog = useMemo(() => {
    return medicines.filter(m => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        m.brand_name.toLowerCase().includes(q) ||
        m.generic_name.toLowerCase().includes(q) ||
        (m.barcode && m.barcode.toLowerCase().includes(q));
      const matchesCat = selectedCategory === 'all' || m.category === selectedCategory;
      return matchesSearch && matchesCat;
    });
  }, [medicines, searchQuery, selectedCategory]);

  return (
    <div className="min-h-screen bg-background pb-16">
      <PageHeader
        title="Pharmacy POS & Dispensary Register"
        rightAction={
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowRxDrawer(true)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 hover:bg-purple-500/25 transition-colors shadow-sm"
            >
              <FileText size={15} />
              <span>Pending Rx ({prescriptions.length})</span>
            </button>
            <button
              onClick={loadData}
              className="p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground transition-colors shadow-sm"
              title="Refresh Catalog & Batches"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        }
      />

      <div className="p-4 md:p-6 max-w-[1600px] mx-auto mt-2">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left 7 Columns: Drug Catalog Browser & Quick Selector */}
          <div className="lg:col-span-7 space-y-4">
            {/* Search and Category Filter */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                <input
                  type="text"
                  placeholder="Scan barcode or type brand / generic name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 h-11 rounded-xl border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-3.5 h-11 rounded-xl border border-input bg-card text-xs font-bold text-foreground shadow-sm focus:outline-none"
              >
                <option value="all">All Drug Classes</option>
                {Array.from(new Set(medicines.map(m => m.category).filter(Boolean))).map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Drug Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[calc(100vh-250px)] overflow-y-auto pr-1">
              {filteredCatalog.map((med) => {
                const medUnits = units.filter(u => u.medicine_id === med.id);
                const defaultUnit = medUnits.find(u => u.is_default_selling) || medUnits[0];
                const medBatches = batches.filter(b => b.medicine_id === med.id && b.status === 'active' && b.current_stock_base > 0);
                const totalBase = medBatches.reduce((acc, b) => acc + (Number(b.current_stock_base) || 0), 0);
                const earliestBatch = medBatches[0];
                const earliestBadge = earliestBatch ? getExpiryBadge(earliestBatch.expiry_date, earliestBatch.status) : null;

                return (
                  <div
                    key={med.id}
                    className="p-4 rounded-2xl border border-border bg-card hover:border-emerald-500/50 hover:shadow-md transition-all flex flex-col justify-between group cursor-pointer"
                    onClick={() => handleAddToCart(med, defaultUnit)}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1.5 mb-1.5">
                        <span className="font-bold text-sm text-foreground line-clamp-1 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                          {med.brand_name}
                        </span>
                        {med.requires_prescription && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-500/15 text-rose-500 shrink-0">
                            Rx
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground italic line-clamp-1">{med.generic_name}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-medium">
                        {med.dosage_form || 'Tablet'} &bull; {med.strength || ''}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-border/60 mt-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[11px] text-muted-foreground font-semibold">
                          {defaultUnit?.unit_name || 'Unit'}:
                        </span>
                        <span className="font-black text-sm text-foreground">
                          {formatCurrency(defaultUnit?.price || 0)}
                        </span>
                      </div>

                      {/* FEFO Batch Indicator */}
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground">
                          Stock: <b className={totalBase === 0 ? 'text-rose-500' : 'text-foreground'}>{totalBase} base</b>
                        </span>
                        {earliestBadge && (
                          <span className={`px-1.5 py-0.5 rounded-full ${earliestBadge.className}`}>
                            FEFO: {earliestBadge.label}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredCatalog.length === 0 && (
                <div className="col-span-full py-16 text-center text-muted-foreground bg-card border border-border rounded-2xl">
                  <Pill size={32} className="mx-auto mb-2 opacity-40" />
                  <p className="font-bold text-sm">No matching medications</p>
                  <p className="text-xs mt-1">Check your search query or add new drugs to the catalog.</p>
                </div>
              )}
            </div>
          </div>

          {/* Right 5 Columns: Dispensary Cart & Checkout Panel */}
          <div className="lg:col-span-5 space-y-4 sticky top-6">
            <div className="bg-card border border-border rounded-3xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <ShoppingCart size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-foreground">Dispensing Order</h3>
                    <p className="text-[10px] text-muted-foreground">Multi-unit deduction & FEFO batch control</p>
                  </div>
                </div>

                {cart.length > 0 && (
                  <button
                    onClick={() => setCart([])}
                    className="text-xs text-rose-500 hover:underline font-bold"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {/* Patient & Doctor Banner */}
              <div className="p-3 rounded-2xl bg-muted/20 border border-border space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground flex items-center gap-1.5">
                    <User size={13} className="text-primary" />
                    <span>Patient:</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewPatientForm(prev => !prev)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                  >
                    {showNewPatientForm ? <X size={11} /> : <Plus size={11} />}
                    <span>{showNewPatientForm ? 'Close' : 'Register Patient'}</span>
                  </button>
                </div>

                <select
                  value={selectedPersonKey}
                  onChange={(e) => handleSelectPerson(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-input bg-card text-xs font-bold text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="">Walk-in Patient (Cash Only)</option>
                  {registeredPeople.map((person) => (
                    <option key={person.key} value={person.key}>
                      {person.name}{person.phone ? ` (${person.phone})` : ''}
                    </option>
                  ))}
                </select>

                <div className="flex items-center justify-between text-[10px]">
                  <span className={`font-semibold ${isRegisteredPerson ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {isRegisteredPerson
                      ? 'Registered Patient • Cash & Credit enabled'
                      : 'Walk-in Patient • Cash Only'}
                  </span>
                  {!isRegisteredPerson && activePrescriptionId && patientName && patientName !== 'Walk-in Patient' && (
                    <span className="text-muted-foreground font-medium truncate max-w-[140px]">
                      Rx: {patientName}
                    </span>
                  )}
                </div>

                {showNewPatientForm && (
                  <form onSubmit={handleQuickRegisterPatient} className="pt-2 border-t border-border/60 space-y-1.5">
                    <input
                      type="text"
                      required
                      value={newPatientName}
                      onChange={(e) => setNewPatientName(e.target.value)}
                      placeholder="Full patient name *"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-input bg-card text-xs text-foreground focus:outline-none focus:border-primary"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newPatientPhone}
                        onChange={(e) => setNewPatientPhone(e.target.value)}
                        placeholder="Phone number (optional)"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-input bg-card text-xs text-foreground focus:outline-none focus:border-primary"
                      />
                      <button
                        type="submit"
                        disabled={savingNewPatient}
                        className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold hover:opacity-90 disabled:opacity-50"
                      >
                        {savingNewPatient ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </form>
                )}

                {activePrescriptionId && (
                  <div className="pt-1.5 mt-1 border-t border-border/50 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between text-purple-600 dark:text-purple-400 font-semibold">
                      <span>Linked Prescription:</span>
                      <span className="font-mono font-bold">{activeRxMeta?.rxNumber || 'Active Rx ✓'}</span>
                    </div>
                    {(doctorName || activeRxMeta?.diagnosis) && (
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>{doctorName ? `Dr. ${doctorName.replace(/^Dr\.?\s*/i, '')}` : 'Prescriber'}</span>
                        {activeRxMeta?.diagnosis && (
                          <span className="truncate max-w-[160px] text-foreground/80 font-medium" title={activeRxMeta.diagnosis}>
                            {activeRxMeta.diagnosis}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Cart Items List */}
              <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                {cart.map((item, idx) => {
                  const lineTotal = item.quantity * item.unit.price;
                  const primaryAlloc = item.allocations[0];
                  const batchBadge = primaryAlloc ? getExpiryBadge(primaryAlloc.batch.expiry_date, primaryAlloc.batch.status) : null;

                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl bg-background border border-border space-y-2 text-xs shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-foreground text-sm truncate">{item.medicine.brand_name}</p>
                          <p className="text-[11px] text-muted-foreground italic truncate">{item.medicine.generic_name}</p>
                        </div>
                        <span className="font-black text-sm text-foreground shrink-0">
                          {formatCurrency(lineTotal)}
                        </span>
                      </div>

                      {/* Multi-Unit Packaging Selector & Quantity Counter */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-muted-foreground font-semibold">Unit:</span>
                          <select
                            value={item.unit.id}
                            onChange={(e) => handleUpdateUnit(idx, e.target.value)}
                            className="px-2 py-1 rounded-lg border border-input bg-card text-xs font-bold text-foreground"
                          >
                            {item.availableUnits.map(u => (
                              <option key={u.id} value={u.id}>
                                {u.unit_name} ({formatCurrency(u.price)})
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Qty Controls */}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(idx, -1)}
                            className="w-7 h-7 rounded-lg bg-card border border-border flex items-center justify-center hover:bg-muted font-bold"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => handleSetQuantityDirect(idx, parseFloat(e.target.value) || 1)}
                            className="w-12 h-7 text-center rounded-lg border border-border bg-card font-black text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(idx, 1)}
                            className="w-7 h-7 rounded-lg bg-card border border-border flex items-center justify-center hover:bg-muted font-bold"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveFromCart(idx)}
                            className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg ml-1"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {/* FEFO Batch Allocation Display */}
                      <div className="pt-1.5 border-t border-border/50 flex items-center justify-between text-[10px]">
                        {primaryAlloc ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-foreground">
                              Batch: {primaryAlloc.batch.batch_number}
                            </span>
                            <span className={`px-1.5 py-0.2 rounded-full ${batchBadge?.className}`}>
                              Exp: {primaryAlloc.batch.expiry_date}
                            </span>
                          </div>
                        ) : (
                          <span className="text-amber-500 font-semibold flex items-center gap-1">
                            <AlertTriangle size={11} />
                            <span>No active batch (Stockless)</span>
                          </span>
                        )}
                        <span className="text-muted-foreground">
                          Deduct: {item.quantity * item.unit.multiplier_to_base} base
                        </span>
                      </div>
                    </div>
                  );
                })}

                {cart.length === 0 && (
                  <div className="py-10 text-center text-muted-foreground border border-dashed border-border rounded-2xl">
                    <ShoppingCart size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="font-bold text-xs">Cart is empty</p>
                    <p className="text-[11px] mt-0.5">Click any medicine or load a prescription</p>
                  </div>
                )}
              </div>

              {/* Financial Calculation Summary */}
              {cart.length > 0 && (
                <div className="pt-3 border-t border-border space-y-2 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal</span>
                    <span className="font-bold text-foreground">{formatCurrency(subtotal)}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Discount</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="w-24 px-2 py-1 text-right rounded-lg border border-input bg-card text-xs font-bold"
                    />
                  </div>

                  <div className="flex justify-between items-center text-sm font-black text-foreground pt-1 border-t border-border">
                    <span>Net Total</span>
                    <span className="text-base text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(netTotal)}
                    </span>
                  </div>

                  {/* Payment Mode */}
                  <div className="grid grid-cols-2 gap-1.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod('cash');
                        setPaidAmount('');
                        const matchedAcc = getMatchingAccountId('cash', paymentAccounts);
                        if (matchedAcc) setPaymentAccountId(matchedAcc);
                      }}
                      className={`py-2 rounded-lg text-[11px] font-bold uppercase transition-all ${
                        paymentMethod === 'cash'
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-muted text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      CASH
                    </button>

                    <button
                      type="button"
                      disabled={!isRegisteredPerson}
                      title={!isRegisteredPerson ? 'Select or register a patient to enable Credit' : 'Credit / Partial Payment'}
                      onClick={() => {
                        if (!isRegisteredPerson) return;
                        setPaymentMethod('credit');
                        const matchedAcc = getMatchingAccountId('credit', paymentAccounts);
                        if (matchedAcc) setPaymentAccountId(matchedAcc);
                      }}
                      className={`py-2 rounded-lg text-[11px] font-bold uppercase transition-all ${
                        !isRegisteredPerson
                          ? 'bg-muted/50 text-muted-foreground/40 cursor-not-allowed border border-dashed border-border'
                          : paymentMethod === 'credit'
                            ? 'bg-amber-600 text-white shadow-sm'
                            : 'bg-muted text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      CREDIT
                    </button>
                  </div>

                  {!isRegisteredPerson && (
                    <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5">
                      Walk-in Patient selected: Credit (Deyn) is restricted to registered patients.
                    </div>
                  )}

                  {paymentMethod === 'credit' && isRegisteredPerson && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-foreground shrink-0">Amount Paid Now (Optional):</span>
                        <input
                          type="number"
                          min="0"
                          max={netTotal}
                          step="0.01"
                          value={paidAmount}
                          onChange={(e) => setPaidAmount(e.target.value)}
                          placeholder="0.00"
                          className="w-24 text-right px-2 py-1 rounded-lg border border-input bg-card text-xs font-bold text-foreground focus:outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-amber-500/20">
                        <span className="font-semibold text-amber-700 dark:text-amber-300">Remaining Balance (Deyn):</span>
                        <span className="font-black text-amber-700 dark:text-amber-300">{formatCurrency(balanceRemaining)}</span>
                      </div>
                    </div>
                  )}

                  {paymentAccounts.length > 0 && amountPaidEffective > 0 && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-semibold text-muted-foreground shrink-0">Deposit To:</span>
                      <select
                        value={paymentAccountId}
                        onChange={(e) => setPaymentAccountId(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-input bg-card text-xs font-bold text-foreground focus:outline-none focus:border-primary"
                      >
                        {paymentAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.account_name} ({acc.account_type})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Complete Dispensing Button */}
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDispenseAndCheckout}
                    className={`w-full mt-3 py-3 rounded-2xl text-sm font-black text-white transition-colors shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 ${
                      paymentMethod === 'credit'
                        ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/20'
                        : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                    }`}
                  >
                    <CheckCircle2 size={18} />
                    <span>
                      {isSubmitting
                        ? 'Processing Dispensation...'
                        : paymentMethod === 'credit'
                          ? (amountPaidEffective > 0
                              ? `Pay ${formatCurrency(amountPaidEffective)} + ${formatCurrency(balanceRemaining)} Deyn`
                              : `Record Credit (${formatCurrency(balanceRemaining)} Deyn)`)
                          : `Dispense & Settle (${formatCurrency(netTotal)})`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Prescription Drawer / Selector */}
      {showRxDrawer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-border pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-purple-500" />
                <h3 className="font-black text-lg text-foreground">Pending Prescriptions Queue</h3>
              </div>
              <button onClick={() => setShowRxDrawer(false)} className="p-1 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>

            <div className="overflow-y-auto space-y-2.5 flex-1 pr-1">
              {prescriptions.map((rx) => {
                const rxItems = prescriptionItems.filter(i => i.prescription_id === rx.id);

                return (
                  <div
                    key={rx.id}
                    className="p-4 rounded-2xl border border-border bg-background hover:border-purple-500/40 transition-all flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                          {rx.prescription_number}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-purple-500/15 text-purple-500 font-bold">
                          Pending
                        </span>
                      </div>
                      <p className="font-bold text-sm text-foreground mt-1">{rx.patient_name}</p>
                      <p className="text-muted-foreground mt-0.5">
                        Dr. {rx.doctor_name || 'Physician'} &bull; {rxItems.length} meds: {rxItems.map(i => i.medicine_name).slice(0, 2).join(', ')}...
                      </p>
                    </div>

                    <button
                      onClick={() => loadPrescriptionIntoCart(rx)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shrink-0"
                    >
                      Load into POS
                    </button>
                  </div>
                );
              })}

              {prescriptions.length === 0 && (
                <div className="py-12 text-center text-muted-foreground">
                  <CheckCircle2 size={32} className="mx-auto mb-2 text-emerald-500 opacity-60" />
                  <p className="font-bold text-sm">No Pending Prescriptions</p>
                  <p className="text-xs mt-0.5">All clinical orders have been dispensed.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Completed Dispensing Receipt / Print Modal */}
      {completedSale && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto mb-2">
                <CheckCircle2 size={24} />
              </div>
              <h3 className="font-black text-xl text-foreground">Dispensation Successful!</h3>
              <p className="text-xs font-mono text-muted-foreground">Invoice #{completedSale.invoice_number}</p>
            </div>

            {/* Thermal Slip Preview */}
            <div ref={receiptRef} className="p-4 rounded-2xl bg-muted/20 border border-border text-xs font-mono space-y-3">
              <div className="text-center border-b border-border pb-2 space-y-0.5">
                <p className="font-black text-sm text-foreground">{currentStore?.store_name || 'Pharmacy Dispensary'}</p>
                <p className="text-[10px] text-muted-foreground">{currentStore?.location || ''}</p>
                <p className="text-[10px] text-muted-foreground">Tel: {currentStore?.phone || ''}</p>
              </div>

              <div className="text-[11px] space-y-0.5 border-b border-border pb-2">
                <p><span className="text-muted-foreground">Patient:</span> <b>{completedSale.patient_name}</b></p>
                <p><span className="text-muted-foreground">Date:</span> {new Date().toLocaleString()}</p>
                <p><span className="text-muted-foreground">Dispensed By:</span> {completedSale.dispensed_by}</p>
              </div>

              <div className="space-y-1.5 border-b border-border pb-2">
                {completedSale.items.map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between items-start text-[11px]">
                    <div>
                      <p className="font-bold text-foreground">{it.medicine_name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {it.quantity} {it.unit_name} &bull; Lot: {it.batch_number} {it.expiry_date ? `(Exp: ${it.expiry_date})` : ''}
                      </p>
                    </div>
                    <span className="font-bold">{formatCurrency(it.total_price)}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 text-[11px] pt-1">
                <div className="flex justify-between"><span>Subtotal:</span><span>{formatCurrency(completedSale.total_amount)}</span></div>
                {completedSale.discount_amount > 0 && (
                  <div className="flex justify-between text-rose-500"><span>Discount:</span><span>-{formatCurrency(completedSale.discount_amount)}</span></div>
                )}
                <div className="flex justify-between font-bold text-foreground">
                  <span>Net Total:</span><span>{formatCurrency(completedSale.net_amount ?? completedSale.total_amount)}</span>
                </div>
                <div className="flex justify-between font-black text-xs text-foreground pt-1 border-t border-border">
                  <span>Total Paid:</span><span>{formatCurrency(completedSale.paid_amount)}</span>
                </div>
                {Number(completedSale.balance_amount) > 0 && (
                  <div className="flex justify-between font-bold text-amber-600 dark:text-amber-400">
                    <span>Credit Balance (Deyn):</span><span>{formatCurrency(completedSale.balance_amount)}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl text-xs font-bold border border-border bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center gap-1.5"
              >
                <Printer size={15} />
                <span>Print Dispensing Slip</span>
              </button>

              <button
                type="button"
                onClick={() => setCompletedSale(null)}
                className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

