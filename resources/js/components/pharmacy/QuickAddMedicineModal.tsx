import { useState, useEffect, lazy, Suspense } from 'react';
import { api } from '@/api';
import { Pill, Plus, Trash2, Layers, X, ScanBarcode } from 'lucide-react';
import type { PharmacyMedicine, PharmacyUnit } from '@/lib/pharmacy';
import { toast } from 'sonner';

const BarcodeScanner = lazy(() => import('@/components/BarcodeScanner'));

export interface QuickAddPackagingUnitDraft {
  unit_name: string;
  is_base_unit: boolean;
  multiplier_to_base: number;
  price: number;
  cost_price: number;
  is_default_selling: boolean;
}

const COMMON_DOSAGE_FORMS = [
  'Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Ointment',
  'Cream', 'Drops', 'Inhaler', 'Solution', 'Gel', 'Suppository', 'Sachet', 'Vial',
];

const COMMON_CATEGORIES = [
  'Antibiotic', 'Analgesic / Pain Relief', 'Antihistamine / Allergy', 'Antihypertensive',
  'Antidiabetic', 'Gastrointestinal / Antacid', 'Vitamins & Supplements', 'Respiratory',
  'Cardiovascular', 'Topical / Dermatological', 'Dental Therapeutics', 'Other',
];

const createDefaultUnits = (): QuickAddPackagingUnitDraft[] => [
  { unit_name: 'Box', is_base_unit: false, multiplier_to_base: 100, price: 15.00, cost_price: 10.00, is_default_selling: false },
  { unit_name: 'Strip', is_base_unit: false, multiplier_to_base: 10, price: 1.80, cost_price: 1.20, is_default_selling: true },
  { unit_name: 'Tablet', is_base_unit: true, multiplier_to_base: 1, price: 0.20, cost_price: 0.12, is_default_selling: false },
];

interface QuickAddMedicineModalProps {
  open: boolean;
  storeId: string;
  onClose: () => void;
  onSuccess: (medicine: PharmacyMedicine, units: PharmacyUnit[]) => void;
}

export default function QuickAddMedicineModal({
  open,
  storeId,
  onClose,
  onSuccess,
}: QuickAddMedicineModalProps) {
  const [brandName, setBrandName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [dosageForm, setDosageForm] = useState(COMMON_DOSAGE_FORMS[0]);
  const [strength, setStrength] = useState('500mg');
  const [category, setCategory] = useState(COMMON_CATEGORIES[0]);
  const [barcode, setBarcode] = useState('');
  const [sku, setSku] = useState('');
  const [reorderLevel, setReorderLevel] = useState('10');
  const [requiresPrescription, setRequiresPrescription] = useState(false);
  const [packagingUnits, setPackagingUnits] = useState<QuickAddPackagingUnitDraft[]>(createDefaultUnits);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBrandName('');
    setGenericName('');
    setDosageForm(COMMON_DOSAGE_FORMS[0]);
    setStrength('500mg');
    setCategory(COMMON_CATEGORIES[0]);
    setBarcode('');
    setSku(`MED-${Math.floor(1000 + Math.random() * 9000)}`);
    setReorderLevel('10');
    setRequiresPrescription(false);
    setPackagingUnits(createDefaultUnits());
    setIsSubmitting(false);
    setShowScanner(false);
  }, [open]);

  if (!open) return null;

  const handleAddUnitRow = () => {
    setPackagingUnits(prev => [
      ...prev,
      { unit_name: 'Pack', is_base_unit: false, multiplier_to_base: 10, price: 0, cost_price: 0, is_default_selling: false },
    ]);
  };

  const handleRemoveUnitRow = (index: number) => {
    if (packagingUnits.length <= 1) {
      toast.error('At least one packaging unit is required.');
      return;
    }
    if (packagingUnits[index].is_base_unit) {
      toast.error('Cannot remove the Base Unit. Reassign Base Unit first.');
      return;
    }
    setPackagingUnits(prev => prev.filter((_, i) => i !== index));
  };

  const handleSetBaseUnit = (index: number) => {
    setPackagingUnits(prev => prev.map((u, i) => ({
      ...u,
      is_base_unit: i === index,
      multiplier_to_base: i === index ? 1 : u.multiplier_to_base,
    })));
  };

  const handleSetDefaultSelling = (index: number) => {
    setPackagingUnits(prev => prev.map((u, i) => ({
      ...u,
      is_default_selling: i === index,
    })));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || isSubmitting) return;
    if (!brandName.trim() || !genericName.trim()) {
      toast.error('Both Brand Name and Generic Name are required.');
      return;
    }

    const baseUnit = packagingUnits.find(u => u.is_base_unit);
    if (!baseUnit) {
      toast.error('Please designate one unit as the Base Unit.');
      return;
    }

    setIsSubmitting(true);
    try {
      const medPayload = {
        store_id: storeId,
        brand_name: brandName.trim(),
        generic_name: genericName.trim(),
        barcode: barcode.trim() || null,
        sku: sku.trim() || null,
        category,
        dosage_form: dosageForm,
        strength: strength.trim() || null,
        requires_prescription: requiresPrescription,
        reorder_level: parseFloat(reorderLevel) || 10,
        storage_conditions: 'Room Temperature (15-25°C)',
        is_active: true,
      };

      const { data: medData, error: medErr } = await api
        .from('pharmacy_medicines')
        .insert(medPayload)
        .select()
        .single();

      if (medErr || !medData) {
        throw new Error(medErr?.message || 'Failed to save medicine');
      }

      const createdMedicine = (Array.isArray(medData) ? medData[0] : medData) as PharmacyMedicine;
      const createdUnits: PharmacyUnit[] = [];

      for (const u of packagingUnits) {
        if (!u.unit_name.trim()) continue;
        const unitPayload = {
          store_id: storeId,
          medicine_id: createdMedicine.id,
          unit_name: u.unit_name.trim(),
          is_base_unit: u.is_base_unit,
          multiplier_to_base: u.is_base_unit ? 1 : Math.max(1, Number(u.multiplier_to_base) || 1),
          price: Number(u.price) || 0,
          cost_price: Number(u.cost_price) || 0,
          is_default_selling: u.is_default_selling,
        };

        const { data: unitData, error: unitErr } = await api
          .from('pharmacy_units')
          .insert(unitPayload)
          .select()
          .single();

        if (unitErr) throw unitErr;
        if (unitData) {
          createdUnits.push((Array.isArray(unitData) ? unitData[0] : unitData) as PharmacyUnit);
        }
      }

      toast.success(`Medicine "${createdMedicine.brand_name}" added to catalog!`);
      onSuccess(createdMedicine, createdUnits);
    } catch (err: any) {
      toast.error('Failed to add medicine: ' + (err.message || 'Error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-auto max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Pill size={20} />
            </div>
            <div>
              <h3 className="font-black text-lg text-foreground">Quick Add Medicine</h3>
              <p className="text-xs text-muted-foreground">
                Add to Pharmacy Drug Catalog & select immediately for this purchase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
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

          {/* Formulation Details */}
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

          {/* Barcode / SKU / Reorder / Requires Rx */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted-foreground">Barcode / SKU</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Scannable barcode"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="flex-1 min-w-0 px-3.5 h-11 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="w-11 h-11 rounded-xl border border-input bg-background shadow-sm flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
                  title="Scan Barcode"
                >
                  <ScanBarcode size={18} />
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground font-mono">SKU: {sku}</p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted-foreground">Reorder Level (Base Units)</label>
              <input
                type="number"
                min="1"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full px-4 h-11 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 flex flex-col justify-center">
              <label className="p-2.5 h-11 rounded-xl border border-input bg-background flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold text-foreground">Requires Rx</span>
                <input
                  type="checkbox"
                  checked={requiresPrescription}
                  onChange={(e) => setRequiresPrescription(e.target.checked)}
                  className="h-4 w-4 rounded text-primary focus:ring-primary"
                />
              </label>
            </div>
          </div>

          {/* Packaging Hierarchy & Selling Units */}
          <div className="p-4 rounded-2xl border border-border bg-muted/20 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-foreground flex items-center gap-1.5">
                  <Layers size={16} className="text-primary" />
                  <span>Packaging Hierarchy & Selling Units</span>
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Define tiers (e.g. 1 Box = 10 Strips = 100 Tablets). Stock is entered on the Purchase row.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddUnitRow}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:opacity-90 transition-opacity flex items-center gap-1 shrink-0"
              >
                <Plus size={12} />
                <span>Add Unit</span>
              </button>
            </div>

            <div className="space-y-2 mt-2">
              {packagingUnits.map((u, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-card border border-border flex flex-col sm:flex-row flex-wrap items-start sm:items-end gap-2.5 text-xs"
                >
                  <div className="w-full sm:w-28 space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Unit Name</label>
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

                  <div className="w-full sm:w-24 space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Multiplier</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      disabled={u.is_base_unit}
                      value={u.multiplier_to_base}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 1;
                        setPackagingUnits(prev => prev.map((item, i) => i === idx ? { ...item, multiplier_to_base: val } : item));
                      }}
                      className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground disabled:opacity-50"
                    />
                  </div>

                  <div className="w-full sm:w-24 space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Cost Price</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={u.cost_price}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setPackagingUnits(prev => prev.map((item, i) => i === idx ? { ...item, cost_price: val } : item));
                      }}
                      className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground"
                    />
                  </div>

                  <div className="w-full sm:w-24 space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Sell Price</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={u.price}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setPackagingUnits(prev => prev.map((item, i) => i === idx ? { ...item, price: val } : item));
                      }}
                      className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 h-9">
                    <button
                      type="button"
                      onClick={() => handleSetBaseUnit(idx)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors whitespace-nowrap ${
                        u.is_base_unit
                          ? 'bg-blue-500 text-white border-blue-500'
                          : 'bg-muted text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {u.is_base_unit ? 'Base ✓' : 'Set Base'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetDefaultSelling(idx)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors whitespace-nowrap ${
                        u.is_default_selling
                          ? 'bg-emerald-500 text-white border-emerald-500'
                          : 'bg-muted text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {u.is_default_selling ? 'Default ✓' : 'Default'}
                    </button>

                    {!u.is_base_unit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveUnitRow(idx)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                        title="Remove unit tier"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-muted text-foreground hover:bg-muted/80 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-md disabled:opacity-50"
            >
              {isSubmitting ? 'Saving Medicine...' : 'Save Medicine & Select'}
            </button>
          </div>
        </form>
      </div>

      {showScanner && (
        <Suspense fallback={null}>
          <BarcodeScanner
            onScan={(code) => {
              setBarcode(code);
              setShowScanner(false);
            }}
            onClose={() => setShowScanner(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

