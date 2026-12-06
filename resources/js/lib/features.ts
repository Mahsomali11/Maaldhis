export const FEATURE_KEYS = {
  pos_sales: 'pos_sales',
  inventory: 'inventory',
  inventory_categories: 'inventory_categories',
  purchases: 'purchases',
  quick_add: 'quick_add',
  weighted_average_costing: 'weighted_average_costing',
  customers: 'customers',
  credit_sales: 'credit_sales',
  supplier_credit_records: 'supplier_credit_records',
  expenses: 'expenses',
  cash_flow: 'cash_flow',
  account_transfers: 'account_transfers',
  staff_accounts: 'staff_accounts',
  advanced_reports: 'advanced_reports',
  profit_loss: 'profit_loss',
  valuation_report: 'valuation_report',
  multi_store: 'multi_store',
  api_integrations: 'api_integrations',
  payment_integrations: 'payment_integrations',
  stock_transfers: 'stock_transfers',
  suppliers: 'suppliers',
  returns: 'returns',
  receipt_history: 'receipt_history',
  stock_report: 'stock_report',
  editable_price: 'editable_price',
  dental_patients: 'dental_patients',
  dental_appointments: 'dental_appointments',
  dental_charting: 'dental_charting',
  dental_billing: 'dental_billing',
  dental_catalog: 'dental_catalog',
  pharmacy_dashboard: 'pharmacy_dashboard',
  pharmacy_pos: 'pharmacy_pos',
  pharmacy_medicines: 'pharmacy_medicines',
  pharmacy_batches: 'pharmacy_batches',
  pharmacy_prescriptions: 'pharmacy_prescriptions',
  pharmacy_patients: 'pharmacy_patients',
  pharmacy_doctors: 'pharmacy_doctors',
  hrm_attendance: 'hrm_attendance',
  hrm_employees: 'hrm_employees',
  hrm_shifts: 'hrm_shifts',
  hrm_leaves: 'hrm_leaves',
  hrm_devices: 'hrm_devices',
  restaurant_dashboard: 'restaurant_dashboard',
  restaurant_floor: 'restaurant_floor',
  restaurant_pos: 'restaurant_pos',
  restaurant_kitchen: 'restaurant_kitchen',
  restaurant_menu: 'restaurant_menu',
  restaurant_wastage: 'restaurant_wastage',
} as const;

export type FeatureKey = keyof typeof FEATURE_KEYS;

export const FEATURE_GROUPS = [
  {
    name: 'Inventory Module',
    features: [
      { key: 'inventory', label: 'Item Management' },
      { key: 'inventory_categories', label: 'Categories & Subcategories' },
      { key: 'purchases', label: 'Purchases & Supplier Management' },
      { key: 'quick_add', label: 'Quick-Add Product during Purchase' },
      { key: 'weighted_average_costing', label: 'Weighted Average Cost Recalculation' },
      { key: 'stock_report', label: 'Stock Alerts & Low Stock Reports' },
      { key: 'stock_transfers', label: 'Stock Transfers' },
      { key: 'returns', label: 'Returns' },
      { key: 'suppliers', label: 'Supplier List Directory' },
    ]
  },
  {
    name: 'Sales & POS Module',
    features: [
      { key: 'pos_sales', label: 'POS Register / Start Sale' },
      { key: 'receipt_history', label: 'Sales Invoices & Receipts' },
      { key: 'editable_price', label: 'Editable Selling Price on Purchase' },
      { key: 'customers', label: 'Customer Management' },
    ]
  },
  {
    name: 'Financials & Accounts',
    features: [
      { key: 'cash_flow', label: 'Cash Flow (Inflow & Outflow)' },
      { key: 'account_transfers', label: 'Internal Account Transfers' },
      { key: 'payment_integrations', label: 'Payment Accounts (Cash / Merchant)' },
      { key: 'expenses', label: 'Expense Tracking' },
    ]
  },
  {
    name: 'Credit Records',
    features: [
      { key: 'credit_sales', label: 'Customer Credit Management & Settlement' },
      { key: 'supplier_credit_records', label: 'Supplier Credit Management & Settlement' },
    ]
  },
  {
    name: 'Analytics & Reports',
    features: [
      { key: 'advanced_reports', label: 'Daily/Monthly Sales Reports' },
      { key: 'profit_loss', label: 'Profit & Loss Statements' },
      { key: 'valuation_report', label: 'Inventory Cost Valuation Reports' },
    ]
  },
  {
    name: 'System & Integrations',
    features: [
      { key: 'staff_accounts', label: 'Staff Accounts' },
      { key: 'multi_store', label: 'Multi-Store Support' },
      { key: 'api_integrations', label: 'API Integrations' },
    ]
  },
  {
    name: 'Dental Clinic Module',
    features: [
      { key: 'dental_patients', label: 'Patient Records & Medical History' },
      { key: 'dental_appointments', label: 'Dental Appointments & Scheduling' },
      { key: 'dental_charting', label: 'Interactive Dental Charting (Odontogram)' },
      { key: 'dental_billing', label: 'Treatment Billing & Dental Invoicing' },
      { key: 'dental_catalog', label: 'Dental Services & Items Catalog' },
    ]
  },
  {
    name: 'Pharmacy & Dispensary Module',
    features: [
      { key: 'pharmacy_dashboard', label: 'Pharmacy Dashboard & Expiry Alerts' },
      { key: 'pharmacy_pos', label: 'Pharmacy POS & Dispensary Register' },
      { key: 'pharmacy_medicines', label: 'Drug Catalog & Multi-Unit Packaging' },
      { key: 'pharmacy_batches', label: 'Batch/Lot & FEFO Expiry Tracking' },
      { key: 'pharmacy_prescriptions', label: 'Prescriptions & Clinical Dispensing' },
      { key: 'pharmacy_patients', label: 'Pharmacy Patients & History' },
      { key: 'pharmacy_doctors', label: 'Doctors & Prescribers Directory' },
    ]
  },
  {
    name: 'HRM & Biometric Attendance Module',
    features: [
      { key: 'hrm_attendance', label: 'Smart Attendance Reports & Top 3 Early Spotlight' },
      { key: 'hrm_employees', label: 'Employee Directory & Biometric ID Mapping' },
      { key: 'hrm_shifts', label: 'Work Shifts & Grace Period Schedules' },
      { key: 'hrm_leaves', label: 'Employee Leave Requests & Approvals' },
      { key: 'hrm_devices', label: 'Universal Biometric Device Connector' },
    ]
  },
  {
    name: 'Full Restaurant Pro Module',
    features: [
      { key: 'restaurant_dashboard', label: 'Restaurant Dashboard & Live Kitchen Metrics' },
      { key: 'restaurant_floor', label: 'Dining Zones & Table Management' },
      { key: 'restaurant_pos', label: 'Restaurant POS (Dine-In, Takeaway & Delivery)' },
      { key: 'restaurant_kitchen', label: 'Kitchen Order Tickets (KOT) Display' },
      { key: 'restaurant_menu', label: 'Menu, Modifiers, Combos & Recipes' },
      { key: 'restaurant_wastage', label: 'Food & Ingredient Wastage Log' },
    ]
  }
];

// All available features with display labels, flattened for backwards compatibility
export const ALL_FEATURES: { key: FeatureKey; label: string }[] = FEATURE_GROUPS.flatMap(g => g.features) as { key: FeatureKey; label: string }[];

// Map routes to feature keys
export const ROUTE_FEATURE_MAP: Record<string, FeatureKey> = {
  '/start-sale': 'pos_sales',
  '/inventory': 'inventory',
  '/categories': 'inventory',
  '/purchases': 'purchases',
  '/customers': 'customers',
  '/credit-record': 'credit_sales',
  '/expenses': 'expenses',
  '/cash-flow': 'cash_flow',
  '/staff-accounts': 'staff_accounts',
  '/sales-report': 'advanced_reports',
  '/stock-transfers': 'stock_transfers',
  '/suppliers': 'suppliers',
  '/returns': 'returns',
  '/receipt-history': 'receipt_history',
  '/stock-report': 'stock_report',
  '/payment-accounts': 'payment_integrations',
  '/patients': 'dental_patients',
  '/appointments': 'dental_appointments',
  '/dental-charting': 'dental_charting',
  '/dental-billing': 'dental_billing',
  '/dental-catalog': 'dental_catalog',
  '/pharmacy': 'pharmacy_dashboard',
  '/pharmacy/dashboard': 'pharmacy_dashboard',
  '/pharmacy/pos': 'pharmacy_pos',
  '/pharmacy/dispense': 'pharmacy_pos',
  '/pharmacy/medicines': 'pharmacy_medicines',
  '/pharmacy/catalog': 'pharmacy_medicines',
  '/pharmacy/batches': 'pharmacy_batches',
  '/pharmacy/prescriptions': 'pharmacy_prescriptions',
  '/pharmacy/patients': 'pharmacy_patients',
  '/pharmacy/doctors': 'pharmacy_doctors',
};
