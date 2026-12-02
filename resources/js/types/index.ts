// Types for the Maaldhis POS system
export interface Category {
  id: string;
  store_id: string;
  parent_id?: string | null;
  name: string;
  description?: string;
  created_at: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  created_at: string;
}

export interface Store {
  id: string;
  owner_user_id: string;
  store_name: string;
  store_code: string;
  location: string;
  phone: string;
  currency: string;
  logo_url: string;
  show_logo_on_receipt: boolean;
  receipt_thank_you_message: string;
  receipt_footer_text: string;
  receipt_template?: string;
  primary_color?: string;
  secondary_color?: string;
  country?: string;
  tax_enabled?: boolean;
  tax_rate?: number;
  low_stock_threshold?: number;
  business_type?: string;
  has_pharmacy_module?: boolean;
  created_at: string;
}

export interface StoreUser {
  id: string;
  store_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'cashier' | 'inventory_manager';
  is_active: boolean;
}

export interface Customer {
  id: string;
  store_id: string;
  customer_code: string;
  name: string;
  phone: string;
  customer_type?: 'retail' | 'wholesale';
  credit_limit?: number | null;
  address: string;
  created_at: string;
}

export interface Supplier {
  id: string;
  store_id: string;
  supplier_code: string;
  name: string;
  phone: string;
  address: string;
  created_at: string;
}

export interface BulkPricingTier {
  min_qty: number;
  price: number;
  unit_type: 'retail' | 'wholesale';
}

export interface Item {
  id: string;
  store_id: string;
  item_code: string;
  name: string;
  category: string;
  sub_category_id?: string | null;
  sub_category?: Category | null;
  type: 'product' | 'service';
  barcode: string;
  cost_price: number;
  sell_price: number;
  quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  is_service?: boolean;
  image_path?: string;
  allow_decimal_qty?: boolean;
  base_unit?: string | null;
  wholesale_unit?: string | null;
  conversion_factor?: number;
  wholesale_price?: number | null;
  retail_price?: number | null;
  bulk_pricing_tiers?: BulkPricingTier[] | null;
  created_at: string;
}

export interface DentalItem {
  id: string;
  store_id: string;
  name: string;
  code?: string | null;
  cost_price: number;
  retail_price: number;
  stock_quantity: number;
  reorder_level: number;
  category?: string | null;
  description?: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface Sale {
  id: string;
  store_id: string;
  receipt_no: string;
  customer_id: string | null;
  staff_user_id: string;
  sale_type: 'cash' | 'credit' | 'mixed';
  pricing_tier?: 'retail' | 'wholesale' | 'mixed';
  subtotal: number;
  discount: number;
  tax: number;
  tax_rate?: number;
  total: number;
  paid_amount: number;
  outstanding_amount: number;
  status: 'completed' | 'voided' | 'returned';
  payment_account_id?: string | null;
  payment_splits?: PaymentSplit[] | null;
  sold_at: string;
}

export interface PaymentSplit {
  payment_account_id?: string | null;
  account_name: string;
  method: string;
  amount: number;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  item_id: string;
  item_name?: string;
  quantity: number;
  unit_type?: 'retail' | 'wholesale';
  unit_name?: string | null;
  conversion_factor?: number;
  deducted_base_quantity?: number;
  cost_price: number;
  sell_price: number;
  line_total: number;
}

export interface Payment {
  id: string;
  store_id: string;
  sale_id: string | null;
  customer_id: string | null;
  supplier_id: string | null;
  payment_type: string;
  direction: 'in' | 'out';
  method: 'cash' | 'mpesa' | 'card' | 'bank' | 'other';
  payment_account_id?: string | null;
  amount: number;
  reference: string;
  created_by: string;
  created_at: string;
  user?: { name?: string; full_name?: string };
}

export interface Expense {
  id: string;
  store_id: string;
  expense_type: string;
  amount: number;
  status?: 'active' | 'reversed';
  refund_amount?: number;
  refund_reason?: string | null;
  refunded_at?: string | null;
  refunded_by?: string | null;
  note: string;
  employee_user_id: string | null;
  employee_name?: string;
  supplier_id?: string | null;
  payment_method: string;
  payment_account_id?: string | null;
  created_by: string;
  created_at: string;
  user?: { name?: string; full_name?: string };
  refunder?: { name?: string; full_name?: string };
}

export interface Return {
  id: string;
  store_id: string;
  sale_id: string;
  processed_by: string;
  refund_method: string;
  refund_amount: number;
  created_at: string;
  items?: ReturnItem[];
}

export interface ReturnItem {
  id: string;
  return_id: string;
  sale_item_id: string;
  item_id: string;
  quantity: number;
  amount: number;
}

export interface CashSession {
  id: string;
  store_id: string;
  business_date: string;
  opening_cash: number;
  closing_cash: number;
  opened_by: string;
  closed_by: string | null;
  created_at: string;
}

export interface CashMovement {
  id: string;
  store_id: string;
  cash_session_id: string;
  movement_type: string;
  direction: 'in' | 'out';
  amount: number;
  source_module: string;
  reference_id: string;
  note: string;
  created_at: string;
}

export interface StockTransfer {
  id: string;
  source_store_id: string;
  destination_store_id: string;
  status: 'pending' | 'approved' | 'received' | 'cancelled';
  requested_by: string;
  approved_by: string | null;
  received_by: string | null;
  created_at: string;
  items?: StockTransferItem[];
}

export interface StockTransferItem {
  id: string;
  stock_transfer_id: string;
  item_id: string;
  quantity: number;
}

export interface CustomerDebt {
  id: string;
  store_id: string;
  customer_id: string;
  customer_name?: string;
  customer_phone?: string;
  sale_id: string | null;
  original_amount: number;
  balance_amount: number;
  status: 'open' | 'partial' | 'paid';
  notes?: string | null;
  created_at: string;
}

export interface CartItem {
  item: Item;
  quantity: number;
  line_total: number;
  unit_type?: 'retail' | 'wholesale';
  unit_name?: string;
  unit_price?: number;
  conversion_factor?: number;
  base_quantity?: number;
  applied_bulk_tier?: number | null;
  manual_price?: boolean;
}

export interface Quotation {
  id: string;
  store_id: string;
  quotation_no: string;
  doc_type?: 'quote' | 'delivery';
  customer_id?: string | null;
  customer_name?: string | null;
  pricing_tier: 'retail' | 'wholesale' | 'mixed';
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  valid_until?: string | null;
  status: string;
  converted_sale_id?: string | null;
  notes?: string | null;
  items: any[];
  created_at: string;
}

export interface StaffAccount {
  id: string;
  user_id?: string | null;
  store_id: string;
  full_name: string;
  email: string;
  phone: string;
  role: 'owner' | 'admin' | 'cashier' | 'inventory_manager' | 'dentist' | 'receptionist' | 'clinic_admin' | 'dental_doctor' | 'billing_clerk' | 'pharmacist' | 'dispensary_tech' | 'pharmacy_manager' | 'doctor' | string;
  is_active: boolean;
  created_at: string;
}

export interface Purchase {
  id: string;
  store_id: string;
  reference_no: string;
  supplier_id: string | null;
  user_id: string | null;
  date: string;
  total_amount: number;
  paid_amount: number;
  payment_account_id: string | null;
  status: 'pending' | 'completed' | 'returned' | 'Pending' | 'Completed' | 'Returned';
  notes?: string;
  created_at: string;
  items?: PurchaseItem[];
}

export interface PurchaseItem {
  id: string;
  purchase_id: string;
  item_id: string;
  quantity: number;
  cost_price: number;
  subtotal: number;
  unit_type?: 'base' | 'wholesale';
  unit_id?: string | null;
  unit_name?: string | null;
  conversion_factor?: number;
  base_quantity?: number | null;
  batch_id?: string | null;
  batch_number?: string | null;
  expiry_date?: string | null;
  returned_quantity?: number;
  returned_base_quantity?: number;
}

export interface Patient {
  id: string;
  store_id: string;
  patient_code?: string;
  full_name: string;
  phone?: string;
  email?: string;
  gender?: string;
  age?: number | null;
  date_of_birth?: string | null;
  address?: string;
  blood_group?: string;
  allergies?: string;
  medical_history?: string;
  dental_history?: string;
  primary_diagnosis?: string;
  assigned_doctor_id?: string | null;
  assigned_doctor_name?: string | null;
  notes?: string;
  next_recall_date?: string | null;
  recall_notes?: string | null;
  created_at: string;
  invoices?: DentalTreatment[];
  treatments?: DentalTreatment[];
  appointments?: Appointment[];
  dentalCharts?: DentalChartEntry[];
  dental_charts?: DentalChartEntry[];
  payments?: any[];
}

export interface Appointment {
  id: string;
  store_id: string;
  patient_id?: string | null;
  patient_name: string;
  patient_phone?: string;
  doctor_id?: string | null;
  doctor_name?: string;
  chair_name?: string | null;
  service_id?: string | null;
  appointment_date: string;
  appointment_time?: string;
  duration_minutes?: number;
  reason?: string;
  status: 'scheduled' | 'checked_in' | 'in_chair' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
  notes?: string;
  created_by?: string | null;
  created_at: string;
}

export interface Doctor {
  id: string;
  store_id: string;
  staff_account_id?: string | null;
  user_id?: string | null;
  name: string;
  specialization: string;
  license_number?: string;
  phone?: string;
  email?: string;
  working_hours?: string;
  is_active: boolean;
  notes?: string;
  created_at: string;
  updated_at?: string;
}

export interface DentalChartEntry {
  id: string;
  store_id: string;
  patient_id: string;
  dentition_type?: 'adult' | 'pediatric';
  tooth_number: number;
  tooth_code?: string;
  fdi_number?: string;
  tooth_name?: string;
  condition_status: 'healthy' | 'caries' | 'filled' | 'crown' | 'root_canal' | 'missing' | 'extraction_needed' | 'implant';
  surface?: string;
  surfaces?: string[];
  diagnosis?: string;
  icd_code?: string;
  treatment_plan?: string;
  cdt_code?: string;
  notes?: string;
  radiograph_notes?: string;
  updated_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DentalToothHistory {
  id: string;
  store_id: string;
  patient_id: string;
  dentition_type: 'adult' | 'pediatric';
  tooth_number: number;
  tooth_code?: string | null;
  fdi_number?: string | null;
  condition_status: string;
  surface?: string | null;
  diagnosis?: string | null;
  icd_code?: string | null;
  treatment_plan?: string | null;
  cdt_code?: string | null;
  radiograph_notes?: string | null;
  clinical_notes?: string | null;
  recorded_by_name?: string | null;
  created_at: string;
}

export interface DentalTreatmentPlan {
  id: string;
  store_id: string;
  patient_id: string;
  patient_name: string;
  doctor_name?: string | null;
  title: string;
  stage_number: number;
  total_stages: number;
  tooth_numbers?: string | null;
  cdt_code?: string | null;
  estimated_cost: number;
  status: 'planned' | 'in_progress' | 'completed';
  target_date?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface TreatmentLineItem {
  id: string;
  type: 'service' | 'product';
  item_id?: string;
  name: string;
  category?: string;
  cdt_code?: string;
  tooth_number?: string;
  unit_price: number;
  quantity: number;
  total: number;
  current_stock?: number;
}

export interface DentalTreatment {
  id: string;
  store_id: string;
  patient_id?: string | null;
  patient_name: string;
  appointment_id?: string | null;
  invoice_no?: string;
  idempotency_key?: string | null;
  tooth_numbers?: string;
  procedure_name: string;
  category?: string;
  cdt_codes?: string | null;
  diagnosis?: string;
  icd_codes?: string | null;
  prescription?: string;
  doctor_id?: string | null;
  doctor_name?: string;
  doctor_license?: string | null;
  cost: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  payment_method?: string;
  payment_account_id?: string | null;
  status: 'planned' | 'in_progress' | 'completed';
  consent_signed?: boolean;
  consent_signed_at?: string | null;
  consent_notes?: string | null;
  notes?: string;
  items_detail?: TreatmentLineItem[];
  performed_at?: string;
  created_by?: string | null;
  created_at: string;
}

export interface DentalLabOrder {
  id: string;
  store_id: string;
  patient_id: string;
  patient_name: string;
  treatment_id?: string | null;
  doctor_id?: string | null;
  doctor_name?: string | null;
  order_no: string;
  lab_name: string;
  prosthetic_type: string;
  tooth_numbers?: string | null;
  shade?: string | null;
  instructions?: string | null;
  sent_date?: string | null;
  due_date?: string | null;
  received_date?: string | null;
  status: 'pending' | 'sent' | 'in_lab' | 'received' | 'fitted' | 'cancelled';
  cost: number;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DentalConsent {
  id: string;
  store_id: string;
  patient_id: string;
  patient_name: string;
  treatment_id?: string | null;
  doctor_name?: string | null;
  procedure_summary: string;
  risks_disclosed?: string | null;
  patient_signature_name?: string | null;
  witness_name?: string | null;
  signed_at?: string | null;
  status: string;
  created_by?: string | null;
  created_at: string;
}
