export interface PharmacyUnit {
  id: string;
  store_id: string;
  medicine_id: string;
  unit_name: string;
  is_base_unit: boolean;
  multiplier_to_base: number;
  price: number;
  credit_price?: number | null;
  cost_price?: number | null;
  barcode?: string | null;
  is_default_selling: boolean;
  created_at?: string;
}

export interface PharmacyBatch {
  id: string;
  store_id: string;
  medicine_id: string;
  batch_number: string;
  expiry_date: string;
  manufacturing_date?: string | null;
  initial_quantity_base: number;
  current_stock_base: number;
  cost_per_base_unit: number;
  supplier_name?: string | null;
  supplier_id?: string | null;
  location_bin?: string | null;
  status: 'active' | 'quarantined' | 'depleted' | 'expired';
  notes?: string | null;
  created_at?: string;
  medicine?: PharmacyMedicine;
}

export interface PharmacyMedicine {
  id: string;
  store_id: string;
  brand_name: string;
  generic_name: string;
  barcode?: string | null;
  sku?: string | null;
  category?: string | null;
  dosage_form?: string | null; // Tablet, Capsule, Syrup, Suspension, Injection, Ointment, etc.
  strength?: string | null;    // 500mg, 250mg/5ml, 10mg
  manufacturer?: string | null;
  requires_prescription: boolean;
  is_controlled?: boolean;
  is_high_alert?: boolean;
  reorder_level: number;
  storage_conditions?: string | null;
  description?: string | null;
  is_active: boolean;
  units?: PharmacyUnit[];
  batches?: PharmacyBatch[];
  total_base_stock?: number;
  created_at?: string;
}

export interface PrescriptionItem {
  id: string;
  prescription_id: string;
  medicine_id?: string | null;
  medicine_name: string;
  generic_name?: string | null;
  dosage?: string | null;      // 1 Tablet
  frequency?: string | null;   // TDS (3x daily), BD (2x daily), etc.
  duration?: string | null;    // 5 days
  quantity: number;
  dispensed_quantity?: number;
  unit_name: string;
  instructions?: string | null;
  is_dispensed: boolean;
}

export interface Prescription {
  id: string;
  store_id: string;
  patient_id?: string | null;
  patient_name: string;
  patient_phone?: string | null;
  doctor_id?: string | null;
  doctor_name?: string | null;
  prescription_number: string;
  diagnosis?: string | null;
  status: 'pending' | 'partially_dispensed' | 'dispensed' | 'cancelled';
  notes?: string | null;
  dispensed_at?: string | null;
  dispensed_by?: string | null;
  created_at?: string;
  items?: PrescriptionItem[];
}

export interface PharmacySaleItem {
  id: string;
  pharmacy_sale_id: string;
  medicine_id: string;
  batch_id?: string | null;
  medicine_name: string;
  generic_name?: string | null;
  batch_number?: string | null;
  expiry_date?: string | null;
  unit_name: string;
  quantity: number;
  multiplier_to_base: number;
  base_quantity_deducted: number;
  unit_price: number;
  total_price: number;
}

export interface PharmacySale {
  id: string;
  store_id: string;
  prescription_id?: string | null;
  patient_id?: string | null;
  patient_name?: string | null;
  invoice_number: string;
  total_amount: number;
  discount_amount: number;
  net_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  payment_method?: string | null;
  payment_account_id?: string | null;
  dispensed_by?: string | null;
  notes?: string | null;
  created_at: string;
  items?: PharmacySaleItem[];
}

export function calculateDaysUntilExpiry(expiryDateStr: string): number {
  if (!expiryDateStr) return 999;
  const clean = expiryDateStr.split('T')[0].split(' ')[0];
  const parts = clean.split('-').map(Number);
  const expiryMs = parts.length === 3 && !parts.some(isNaN)
    ? new Date(parts[0], parts[1] - 1, parts[2]).getTime()
    : new Date(expiryDateStr).getTime();

  if (isNaN(expiryMs)) return 999;
  const now = new Date();
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.ceil((expiryMs - todayMs) / (1000 * 60 * 60 * 24));
}

export function getExpiryBadge(expiryDateStr: string, status = 'active'): {
  label: string;
  days: number;
  className: string;
  isUrgent: boolean;
  isExpired: boolean;
} {
  if (status === 'quarantined') {
    return {
      label: 'Quarantined',
      days: 0,
      className: 'bg-amber-500/20 text-amber-500 border border-amber-500/30 font-bold',
      isUrgent: true,
      isExpired: false,
    };
  }

  const days = calculateDaysUntilExpiry(expiryDateStr);

  if (days <= 0 || status === 'expired') {
    return {
      label: `Expired (${Math.abs(days)}d ago)`,
      days,
      className: 'bg-rose-500/20 text-rose-500 border border-rose-500/40 font-bold',
      isUrgent: true,
      isExpired: true,
    };
  }

  if (days <= 30) {
    return {
      label: `Expiring in ${days} days!`,
      days,
      className: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-bold animate-pulse',
      isUrgent: true,
      isExpired: false,
    };
  }

  if (days <= 60) {
    return {
      label: `Expiring in ${days} days`,
      days,
      className: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30 font-semibold',
      isUrgent: true,
      isExpired: false,
    };
  }

  if (days <= 90) {
    return {
      label: `${days} days left`,
      days,
      className: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30',
      isUrgent: false,
      isExpired: false,
    };
  }

  return {
    label: `${days} days left`,
    days,
    className: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    isUrgent: false,
    isExpired: false,
  };
}

export function formatMultiUnitStock(baseQuantity: number, units: PharmacyUnit[] = []): string {
  if (!units || units.length === 0) {
    return `${baseQuantity} Base Units`;
  }

  const sortedUnits = [...units].sort((a, b) => b.multiplier_to_base - a.multiplier_to_base);
  const baseUnit = sortedUnits.find(u => u.is_base_unit) || sortedUnits[sortedUnits.length - 1];

  let remaining = baseQuantity;
  const parts: string[] = [];

  for (const u of sortedUnits) {
    if (u.multiplier_to_base > 1 && remaining >= u.multiplier_to_base) {
      const count = Math.floor(remaining / u.multiplier_to_base);
      remaining = remaining % u.multiplier_to_base;
      parts.push(`${count} ${u.unit_name}${count > 1 ? 's' : ''}`);
    }
  }

  if (remaining > 0 || parts.length === 0) {
    parts.push(`${remaining} ${baseUnit?.unit_name || 'Unit'}${remaining !== 1 ? 's' : ''}`);
  }

  return parts.join(', ');
}

/**
 * FEFO (First Expired, First Out) batch allocation algorithm.
 * Sorts active non-quarantined batches by expiry_date ASC and allocates stock sequentially.
 */
export function allocateBatchesFefo(
  batches: PharmacyBatch[],
  requiredBaseQty: number
): {
  batch: PharmacyBatch;
  deductBaseQty: number;
}[] {
  const activeBatches = batches
    .filter(b => b.status === 'active' && b.current_stock_base > 0 && calculateDaysUntilExpiry(b.expiry_date) > 0)
    .sort((a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime());

  const allocations: { batch: PharmacyBatch; deductBaseQty: number }[] = [];
  let remainingNeeded = requiredBaseQty;

  for (const b of activeBatches) {
    if (remainingNeeded <= 0) break;
    const canTake = Math.min(b.current_stock_base, remainingNeeded);
    allocations.push({ batch: b, deductBaseQty: canTake });
    remainingNeeded -= canTake;
  }

  return allocations;
}

