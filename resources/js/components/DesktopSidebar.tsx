import { router, usePage } from '@inertiajs/react';
import {
  Home, Receipt, TrendingUp, CreditCard, Undo2, Package, BarChart3,
  Users, ArrowLeftRight, Clock, Truck, UserCog, FileText, ShoppingCart,
  Settings, BookOpen, HelpCircle, Store, LogOut, ChevronDown, Check, Plus, Lock, User, Wallet,
  ChevronsUpDown, ShieldCheck, LayoutDashboard, Database, Smartphone, DollarSign, Layers,
  Stethoscope, Calendar, HeartPulse, UserCheck, Pill, Briefcase, Scale, Landmark,
  ClipboardCheck, ShieldAlert, Trash2, CalendarCheck, X, UtensilsCrossed
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { useAdmin } from '@/context/AdminContext';
import { useFeatureAccess } from '@/hooks/useFeatureAccess';
import { useSystemBranding } from '@/hooks/usePlatformName';
import { ROUTE_FEATURE_MAP } from '@/lib/features';
import type { FeatureKey } from '@/lib/features';
import OfflineSyncIndicator from './OfflineSyncIndicator';
import { useState, useRef, useEffect } from 'react';
import { toast } from 'sonner';

const mainNav = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Start Sale', icon: ShoppingCart, path: '/start-sale' },
  { label: 'Inventory', icon: Package, path: '/inventory', subItems: [
      { label: 'Items', path: '/inventory' },
      { label: 'Categories', path: '/categories' }
  ] },
  { label: 'Sales Report', icon: BarChart3, path: '/sales-report' },
];

const dentalReportsSubItems = [
  { label: 'Procedure Revenue', path: '/dental/reports/procedures' },
  { label: 'Doctor Production', path: '/dental/reports/doctors' },
  { label: 'Patient Balances', path: '/dental/reports/balances' },
  { label: 'Supplies Usage', path: '/dental/reports/supplies' },
];

const dentalMainNav = [
  { label: 'Clinic Dashboard', icon: LayoutDashboard, path: '/dental/dashboard' },
  { label: 'Patients', icon: Users, path: '/patients' },
  { label: 'Appointments', icon: Calendar, path: '/appointments' },
  { label: 'Doctors', icon: UserCheck, path: '/dental-doctors' },
  { label: 'Dental Charting', icon: HeartPulse, path: '/dental-charting' },
  { label: 'Treatment Billing', icon: Stethoscope, path: '/dental-billing' },
  { label: 'Dental Catalog', icon: Layers, path: '/dental-catalog' },
  { label: 'Dental Reports', icon: BarChart3, path: '/dental/reports/procedures', subItems: dentalReportsSubItems },
];

const hrmSubItems = [
  { label: 'Attendance Report', path: '/hrm/attendance' },
  { label: 'Employees', path: '/hrm/employees' },
  { label: 'Departments', path: '/hrm/departments' },
  { label: 'Shifts & Schedules', path: '/hrm/shifts' },
  { label: 'Leave Requests', path: '/hrm/leaves' },
  { label: 'Biometric Devices', path: '/hrm/devices' },
];

const moduleNav = [
  { label: 'Expenses', icon: Receipt, path: '/expenses' },
  { label: 'Cash Flow', icon: TrendingUp, path: '/cash-flow' },
  { label: 'Credit Record', icon: CreditCard, path: '/credit-record' },
  { label: 'Returns', icon: Undo2, path: '/returns' },
  { label: 'Customers', icon: Users, path: '/customers' },
  { label: 'Suppliers', icon: Truck, path: '/suppliers' },
  { label: 'Purchases', icon: ShoppingCart, path: '/purchases' },
  { label: 'Stock Transfers', icon: ArrowLeftRight, path: '/stock-transfers' },
  { label: 'Receipt History', icon: Clock, path: '/receipt-history' },
  { label: 'Quotes & Deliveries', icon: FileText, path: '/quotes-deliveries' },
  { label: 'HRM & Attendance', icon: UserCheck, path: '/hrm/attendance', subItems: hrmSubItems },
  { label: 'Staff Accounts', icon: UserCog, path: '/staff-accounts' },
  { label: 'Activity Log', icon: ShieldCheck, path: '/activity-log' },
  { label: 'Shift Close (Z-Report)', icon: CalendarCheck, path: '/shift-close' },
  { label: 'Stock Report', icon: FileText, path: '/stock-report' },
];

const dentalModuleNav = [
  { label: 'Purchases', icon: ShoppingCart, path: '/purchases' },
  { label: 'Suppliers', icon: Truck, path: '/suppliers' },
  { label: 'Expenses', icon: Receipt, path: '/expenses' },
  { label: 'Cash Flow', icon: TrendingUp, path: '/cash-flow' },
  { label: 'HRM & Attendance', icon: UserCheck, path: '/hrm/attendance', subItems: hrmSubItems },
  { label: 'Staff Accounts', icon: UserCog, path: '/staff-accounts' },
  { label: 'Activity Log', icon: ShieldCheck, path: '/activity-log' },
  { label: 'Shift Close (Z-Report)', icon: CalendarCheck, path: '/shift-close' },
];

const pharmacyMainNav = [
  { label: 'Pharmacy Dashboard', icon: LayoutDashboard, path: '/pharmacy/dashboard' },
  { label: 'Patients', icon: Users, path: '/pharmacy/patients' },
  { label: 'Doctors & Prescribers', icon: Stethoscope, path: '/pharmacy/doctors' },
  { label: 'Prescriptions Queue', icon: FileText, path: '/pharmacy/prescriptions' },
  { label: 'Dispensary POS', icon: ShoppingCart, path: '/pharmacy/pos' },
  { label: 'Drug Catalog', icon: Pill, path: '/pharmacy/medicines' },
  { label: 'Batches & Expiry', icon: Layers, path: '/pharmacy/batches' },
  { label: 'Stock Reconciliation', icon: ClipboardCheck, path: '/pharmacy/stock-reconciliation' },
  { label: 'Controlled / High-Alert Log', icon: ShieldAlert, path: '/pharmacy/controlled-log' },
  { label: 'Batch / Location Transfer', icon: ArrowLeftRight, path: '/pharmacy/batch-transfers' },
  { label: 'Write-Off Log', icon: Trash2, path: '/pharmacy/write-offs' },
  { label: 'End-of-Day Shift Close', icon: CalendarCheck, path: '/pharmacy/shift-close' },
];

const pharmacyModuleNav = [
  { label: 'Sales Report', icon: BarChart3, path: '/sales-report' },
  { label: 'Purchases', icon: ShoppingCart, path: '/purchases' },
  { label: 'Suppliers', icon: Truck, path: '/suppliers' },
  { label: 'Expenses', icon: Receipt, path: '/expenses' },
  { label: 'Cash Flow', icon: TrendingUp, path: '/cash-flow' },
  { label: 'Credit Record', icon: CreditCard, path: '/credit-record' },
  { label: 'Receipt History', icon: Clock, path: '/receipt-history' },
  { label: 'Quotes & Deliveries', icon: FileText, path: '/quotes-deliveries' },
  { label: 'HRM & Attendance', icon: UserCheck, path: '/hrm/attendance', subItems: hrmSubItems },
  { label: 'Staff Accounts', icon: UserCog, path: '/staff-accounts' },
  { label: 'Activity Log', icon: ShieldCheck, path: '/activity-log' },
];

const hrmMainNav = [
  { label: 'HRM Dashboard', icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Attendance Report', icon: FileText, path: '/hrm/attendance' },
  { label: 'Employees', icon: Users, path: '/hrm/employees' },
  { label: 'Departments', icon: Layers, path: '/hrm/departments' },
  { label: 'Shifts & Schedules', icon: Clock, path: '/hrm/shifts' },
  { label: 'Leave Requests', icon: Calendar, path: '/hrm/leaves' },
  { label: 'Biometric Devices', icon: Smartphone, path: '/hrm/devices' },
];

const hrmModuleNav: { label: string; icon: any; path: string }[] = [];

const hrmBottomNav = [
  { label: 'My Profile', icon: User, path: '/profile' },
  { label: 'Staff Accounts', icon: UserCog, path: '/staff-accounts' },
  { label: 'Preferences', icon: Settings, path: '/preferences' },
];

const restaurantMainNav = [
  { label: 'Restaurant Dashboard', icon: LayoutDashboard, path: '/restaurant/dashboard' },
  { label: 'Floor & Tables', icon: Store, path: '/restaurant/floor' },
  { label: 'Restaurant POS', icon: UtensilsCrossed, path: '/restaurant/pos' },
  { label: 'Kitchen Display (KOT)', icon: ClipboardCheck, path: '/restaurant/kitchen' },
  { label: 'Menu & Combos', icon: BookOpen, path: '/restaurant/menu' },
  { label: 'Wastage Log', icon: Trash2, path: '/restaurant/wastage' },
  { label: 'Shift Close (Z-Report)', icon: Lock, path: '/restaurant/shift-close' },
];

const restaurantModuleNav = [
  { label: 'Ingredients / Inventory', icon: Package, path: '/inventory' },
  { label: 'Purchases', icon: ShoppingCart, path: '/purchases' },
  { label: 'Suppliers', icon: Truck, path: '/suppliers' },
  { label: 'Expenses', icon: Receipt, path: '/expenses' },
  { label: 'Cash Flow', icon: TrendingUp, path: '/cash-flow' },
  { label: 'Credit Record', icon: CreditCard, path: '/credit-record' },
  { label: 'Staff Accounts', icon: UserCog, path: '/staff-accounts' },
  { label: 'Activity Log', icon: ShieldCheck, path: '/activity-log' },
];

export const isPharmacyStore = (store: any) => {
  if (!store) return false;
  if (store.business_type === 'pharmacy') return true;
  if (store.business_type === 'dental_clinic' || store.business_type === 'dental' || store.business_type === 'hrm' || store.business_type === 'restaurant') return false;
  if (store.has_pharmacy_module) return true;
  if (typeof store.store_name === 'string' && /pharmacy|dispensary/i.test(store.store_name)) return true;
  return false;
};

const bottomNav = [
  { label: 'My Profile', icon: User, path: '/profile' },
  { label: 'Payment Accounts', icon: Wallet, path: '/payment-accounts' },
  { label: 'Preferences', icon: Settings, path: '/preferences' },
  { label: 'Learning Center', icon: BookOpen, path: '/learning-center' },
  { label: 'Help & Support', icon: HelpCircle, path: '/help' },
];

const accountingNav = [
  { label: 'Chart of Accounts', icon: Layers, path: '/accounting/coa' },
  { label: 'Journal Entries', icon: BookOpen, path: '/accounting/journals' },
  { label: 'General Ledger', icon: FileText, path: '/accounting/ledger' },
  { label: 'Trial Balance', icon: Scale, path: '/accounting/trial-balance' },
  { label: 'Profit & Loss', icon: TrendingUp, path: '/accounting/profit-loss' },
  { label: 'Balance Sheet', icon: Landmark, path: '/accounting/balance-sheet' },
];

interface SidebarNavItemProps {
  label: string;
  icon: any;
  path: string;
  subItems?: { label: string; path: string }[];
  hasFeature: (key: FeatureKey) => boolean;
  isLicenseActive: boolean;
  isExactActive: (path: string) => boolean;
  isActive: (path: string) => boolean;
  openMenus: Record<string, boolean>;
  toggleMenu: (key: string) => void;
  navigate: (url: string, options?: any) => void;
}

function SidebarNavItem({
  label,
  icon: Icon,
  path,
  subItems,
  hasFeature,
  isLicenseActive,
  isExactActive,
  isActive,
  openMenus,
  toggleMenu,
  navigate,
}: SidebarNavItemProps) {
  const featureKey = ROUTE_FEATURE_MAP[path] as FeatureKey | undefined;
  const inPlan = featureKey ? hasFeature(featureKey) : true;
  if (!inPlan) return null;

  const validSubItems = subItems ? subItems.filter(s => {
    const sfKey = ROUTE_FEATURE_MAP[s.path] as FeatureKey | undefined;
    return sfKey ? hasFeature(sfKey) : true;
  }) : undefined;
  const hasSubItems = validSubItems && validSubItems.length > 0;
  const isLocked = Boolean(featureKey && !isLicenseActive);
  const isSubItemActive = Boolean(hasSubItems && validSubItems!.some(s => isExactActive(s.path) || isActive(s.path)));
  const active = hasSubItems ? isSubItemActive : isActive(path);
  const menuKey = path;
  const isOpen = Boolean(hasSubItems && (openMenus[menuKey] || isSubItemActive));

  return (
    <div className="w-full relative px-3">
      <button
        onClick={() => {
          if (isLocked) {
            toast.error('License Expired/Suspended. Please renew your subscription to access this feature.');
            navigate('/upgrade');
          } else if (hasSubItems) {
            toggleMenu(menuKey);
          } else {
            navigate(path);
          }
        }}
        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-bold transition-all ${
          isLocked
            ? 'text-muted-foreground/40 cursor-not-allowed'
            : active
              ? 'bg-primary text-primary-foreground shadow-md'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        }`}
      >
        <div className="flex items-center gap-3">
          <Icon size={18} className={active && !isLocked ? 'text-primary-foreground' : 'text-muted-foreground'} />
          <span className="truncate">{label}</span>
        </div>
        {hasSubItems && <ChevronDown size={14} className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />}
        {isLocked && <Lock size={12} className="opacity-50" />}
      </button>

      {hasSubItems && isOpen && !isLocked && (
        <div className="pl-9 pr-3 py-1.5 mt-1 space-y-1 relative before:content-[''] before:absolute before:left-5 before:top-0 before:bottom-2 before:w-px before:bg-border">
          {validSubItems!.map((subItem) => {
            const subActive = isExactActive(subItem.path) || isActive(subItem.path);
            return (
              <button
                key={subItem.path}
                onClick={() => navigate(subItem.path)}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-semibold transition-all relative ${
                  subActive
                    ? 'text-primary bg-primary/10 shadow-sm border border-primary/20'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                {subActive && <span className="absolute -left-[17px] top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-primary ring-2 ring-background"></span>}
                {subItem.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function DesktopSidebar({ isMobile = false }: { isMobile?: boolean }) {
  const navigate = (url: string, options?: any) => router.visit(url, options);
  const { url, props } = usePage<any>(); 
  const location = { pathname: url.split('?')[0] };
  const { currentStore, stores, setCurrentStore, user, logout, isLicenseActive } = useApp();
  const { admin, isAdminAuthenticated, logout: adminLogout } = useAdmin();
  const { hasFeature } = useFeatureAccess();
  const { systemName, systemLogo } = useSystemBranding();
  
  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [pendingStoreId, setPendingStoreId] = useState<string>('');
  const [confirmSwitchModal, setConfirmSwitchModal] = useState(false);
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
  const toggleMenu = (key: string) => setOpenMenus(prev => ({ ...prev, [key]: !prev[key] }));
  
  const pageAuthUser = props?.auth?.user;
  const hasAssignedStore = Boolean(pageAuthUser?.assigned_store_id || user?.assigned_store_id);
  const isPlatformSuperAdmin = Boolean(
    isAdminAuthenticated ||
    pageAuthUser?.is_super_admin === true ||
    pageAuthUser?.is_admin === true ||
    pageAuthUser?.role === 'super_admin' ||
    (typeof pageAuthUser?.admin_role === 'string' && pageAuthUser.admin_role.trim().length > 0)
  ) && !hasAssignedStore;

  const isAdmin = isPlatformSuperAdmin && location.pathname.startsWith('/admin');
  const displayUser = isAdmin ? (admin || pageAuthUser) : (pageAuthUser || user);
  const role = isAdmin
    ? (admin?.admin_role || pageAuthUser?.admin_role || 'super_admin')
    : (pageAuthUser?.role || user?.role || 'owner');

  const openStoreSwitchModal = () => {
    setPendingStoreId(currentStore?.id || '');
    setConfirmSwitchModal(false);
    setStoreModalOpen(true);
  };

  const isActive = (path: string) => {
    if (location.pathname === path) return true;
    if (path === '/dental/dashboard' && (location.pathname === '/dental/dashboard' || (location.pathname === '/dashboard' && isDentalClinic))) return true;
    if (path === '/dashboard' && (location.pathname === '/dashboard' || location.pathname === '/hrm-dashboard' || (location.pathname === '/dental/dashboard' && isDentalClinic))) return true;
    if (path === '/hrm/attendance' && (location.pathname === '/hrm/attendance' || location.pathname === '/hrm-attendance' || location.pathname === '/attendance')) return true;
    if (path === '/hrm-attendance' && (location.pathname === '/hrm-attendance' || location.pathname === '/hrm/attendance' || location.pathname === '/attendance')) return true;
    if (path === '/pharmacy/dashboard' && (location.pathname === '/pharmacy' || location.pathname === '/pharmacy/dashboard')) return true;
    if (path === '/pharmacy' && (location.pathname === '/pharmacy/dashboard' || location.pathname === '/pharmacy')) return true;
    if (path === '/pharmacy/medicines' && (location.pathname === '/pharmacy/medicines' || location.pathname === '/pharmacy/catalog')) return true;
    if (path === '/pharmacy/pos' && (location.pathname === '/pharmacy/pos' || location.pathname === '/pharmacy/dispense')) return true;
    if (path === '/sales-report' && location.pathname === '/pharmacy/sales-report') return true;
    return path !== '/inventory' && path !== '/pharmacy' && path !== '/pharmacy/dashboard' && location.pathname.startsWith(path + '/');
  };
  const isExactActive = (path: string) => location.pathname === path;

  const isHrmStore = currentStore?.business_type === 'hrm';
  const isHrmOnlyRole = ['hr_manager', 'hrm_officer', 'hrm_staff'].includes(String(role || '').toLowerCase());
  const isDentalClinic = currentStore?.business_type === 'dental_clinic';
  const isRestaurant = currentStore?.business_type === 'restaurant';
  const isPharmacyMode = isPharmacyStore(currentStore);
  const isPharmacyEnabled = isPharmacyMode;

  const formatRoleLabel = (r: string) => {
    if (['hr_manager', 'hrm_officer', 'hrm_staff'].includes(String(r || '').toLowerCase())) {
      return 'HR Officer';
    }
    if (isHrmStore) {
      if (r === 'owner') return 'Organization Owner';
      if (r === 'admin') return 'HR Manager';
    }
    if (isDentalClinic) {
      if (r === 'admin' || r === 'clinic_admin') return 'Clinic Admin';
      if (r === 'dentist' || r === 'dental_doctor') return 'Dentist';
      if (r === 'receptionist' || r === 'front_desk') return 'Receptionist';
      if (r === 'cashier' || r === 'billing_clerk') return 'Billing Clerk';
      if (r === 'owner') return 'Owner';
    }
    if (isPharmacyMode) {
      if (r === 'admin' || r === 'pharmacy_manager') return 'Pharmacy Manager';
      if (r === 'pharmacist') return 'Pharmacist';
      if (r === 'doctor' || r === 'resident_doctor') return 'Resident Doctor';
      if (r === 'dispensary_tech' || r === 'dispenser') return 'Dispensary Tech';
      if (r === 'cashier') return 'Cashier';
      if (r === 'owner') return 'Pharmacy Owner';
    }
    if (r === 'pharmacy_manager') return 'Pharmacy Manager';
    if (r === 'pharmacist') return 'Pharmacist';
    if (r === 'doctor' || r === 'resident_doctor') return 'Resident Doctor';
    if (r === 'dispensary_tech' || r === 'dispenser') return 'Dispensary Tech';
    if (r === 'inventory_manager') return 'Inventory Manager';
    if (r === 'accountant') return 'Accountant';
    return r?.replace(/_/g, ' ') || 'Staff';
  };

  const isItemVisible = (path: string) => {
    if (role === 'superadmin' || role === 'super_admin') return true;
    if (role === 'owner' || role === 'admin' || role === 'clinic_admin' || role === 'pharmacy_manager') {
      if (path.startsWith('/pharmacy') && !isPharmacyEnabled) return false;
      return true;
    }
    if (role === 'accountant') {
      if (path.startsWith('/accounting/')) return true;
      return ['/dashboard', '/profile', '/learning-center', '/help'].includes(path);
    }

    if (isPharmacyMode) {
      if (role === 'pharmacist') {
        const allowedPaths = [
          '/pharmacy/dashboard',
          '/pharmacy',
          '/pharmacy/patients',
          '/pharmacy/doctors',
          '/pharmacy/medicines',
          '/pharmacy/catalog',
          '/pharmacy/batches',
          '/pharmacy/prescriptions',
          '/pharmacy/pos',
          '/pharmacy/dispense',
          '/purchases',
          '/suppliers',
          '/receipt-history',
          '/profile',
          '/learning-center',
          '/help',
        ];
        return allowedPaths.includes(path) || path.startsWith('/pharmacy');
      }
      if (role === 'doctor' || role === 'resident_doctor') {
        const allowedPaths = [
          '/pharmacy/dashboard',
          '/pharmacy',
          '/pharmacy/patients',
          '/pharmacy/doctors',
          '/pharmacy/prescriptions',
          '/pharmacy/medicines',
          '/profile',
          '/learning-center',
          '/help',
        ];
        return allowedPaths.includes(path);
      }
      if (role === 'dispensary_tech' || role === 'dispenser') {
        const allowedPaths = [
          '/pharmacy/dashboard',
          '/pharmacy',
          '/pharmacy/patients',
          '/pharmacy/doctors',
          '/pharmacy/pos',
          '/pharmacy/dispense',
          '/pharmacy/batches',
          '/pharmacy/prescriptions',
          '/pharmacy/medicines',
          '/receipt-history',
          '/profile',
          '/learning-center',
          '/help',
        ];
        return allowedPaths.includes(path);
      }
      if (role === 'cashier' || role === 'billing_clerk') {
        const allowedPaths = [
          '/pharmacy/dashboard',
          '/pharmacy',
          '/pharmacy/patients',
          '/pharmacy/pos',
          '/pharmacy/dispense',
          '/pharmacy/prescriptions',
          '/receipt-history',
          '/expenses',
          '/cash-flow',
          '/shift-close',
          '/profile',
          '/help',
        ];
        return allowedPaths.includes(path);
      }
    }

    if (path.startsWith('/pharmacy')) {
      if (!isPharmacyEnabled) return false;
      if (role === 'pharmacist' || role === 'dispensary_tech' || role === 'dispenser' || role === 'pharmacy_manager') return true;
      if (role === 'dentist' || role === 'dental_doctor' || role === 'doctor' || role === 'resident_doctor') {
        return path === '/pharmacy/prescriptions' || path === '/pharmacy/medicines' || path === '/pharmacy/patients' || path === '/pharmacy/doctors';
      }
      if (role === 'cashier' || role === 'billing_clerk') {
        return path === '/pharmacy/pos' || path === '/pharmacy/prescriptions' || path === '/pharmacy/patients';
      }
      return false;
    }

    if (isDentalClinic) {
      if (role === 'dentist' || role === 'dental_doctor') {
        const allowedPaths = [
          '/dashboard',
          '/patients',
          '/appointments',
          '/dental-doctors',
          '/dental-charting',
          '/dental-billing',
          '/dental-catalog',
          '/shift-close',
          '/dental/reports/procedures',
          '/dental/reports/doctors',
          '/dental/reports/balances',
          '/dental/reports/supplies',
          '/profile',
          '/learning-center',
          '/help',
        ];
        return allowedPaths.includes(path);
      }
      if (role === 'receptionist' || role === 'front_desk') {
        const allowedPaths = [
          '/dashboard',
          '/patients',
          '/appointments',
          '/dental-doctors',
          '/profile',
          '/learning-center',
          '/help',
        ];
        return allowedPaths.includes(path);
      }
      if (role === 'cashier' || role === 'billing_clerk') {
        const allowedPaths = [
          '/dashboard',
          '/patients',
          '/appointments',
          '/dental-doctors',
          '/dental-billing',
          '/dental-catalog',
          '/expenses',
          '/cash-flow',
          '/shift-close',
          '/profile',
          '/learning-center',
          '/help',
        ];
        return allowedPaths.includes(path);
      }
    }

    if (role === 'cashier' || role === 'billing_clerk') {
      const allowedPaths = ['/dashboard', '/start-sale', '/receipt-history', '/quotes-deliveries', '/returns', '/customers', '/profile', '/help', '/expenses', '/patients', '/appointments', '/dental-charting', '/dental-billing', '/dental-catalog'];
      return allowedPaths.includes(path);
    }
    if (role === 'inventory_manager') {
      const allowedPaths = ['/dashboard', '/inventory', '/stock-transfers', '/suppliers', '/purchases', '/stock-report', '/profile', '/help', '/patients', '/appointments', '/dental-charting', '/dental-catalog'];
      return allowedPaths.includes(path);
    }
    return false;
  };

  const hrmOnlyStaffNav = [
    { label: 'Attendance Report', icon: FileText, path: '/hrm/attendance' },
    { label: 'Employees', icon: Users, path: '/hrm/employees' },
    { label: 'Departments', icon: Layers, path: '/hrm/departments' },
    { label: 'Shifts & Schedules', icon: Clock, path: '/hrm/shifts' },
    { label: 'Leave Requests', icon: Calendar, path: '/hrm/leaves' },
    { label: 'Biometric Devices', icon: Smartphone, path: '/hrm/devices' },
  ];

  const hrmOnlyBottomNav = [
    { label: 'My Profile', icon: User, path: '/profile' },
    { label: 'Help & Support', icon: HelpCircle, path: '/help' },
  ];

  const activeMainSource = isHrmOnlyRole
    ? hrmOnlyStaffNav
    : isHrmStore
      ? hrmMainNav
      : isDentalClinic
        ? dentalMainNav
        : isRestaurant
          ? restaurantMainNav
          : isPharmacyMode
            ? pharmacyMainNav
            : mainNav;

  const activeModuleSource = (isHrmStore || isHrmOnlyRole)
    ? hrmModuleNav
    : isDentalClinic
      ? dentalModuleNav
      : isRestaurant
        ? restaurantModuleNav
        : isPharmacyMode
          ? pharmacyModuleNav
          : moduleNav;

  const filteredMainNav = isHrmOnlyRole ? activeMainSource : activeMainSource.filter(item => isItemVisible(item.path));
  const filteredModuleNav = (isHrmStore || isHrmOnlyRole) ? [] : activeModuleSource.filter(item => isItemVisible(item.path));
  const filteredAccountingNav = (isHrmStore || isHrmOnlyRole) ? [] : accountingNav.filter(item => isItemVisible(item.path));
  const filteredBottomNav = isHrmOnlyRole
    ? hrmOnlyBottomNav
    : (isHrmStore ? hrmBottomNav : bottomNav).filter(item => isItemVisible(item.path));

  const sharedNavProps = {
    hasFeature,
    isLicenseActive,
    isExactActive,
    isActive,
    openMenus,
    toggleMenu,
    navigate,
  };

  return (
    <>
      <aside className={`shrink-0 h-[100dvh] sticky top-0 flex flex-col bg-background z-20 ${isMobile ? 'w-full' : 'w-[280px] border-r border-border'}`}>
        
        {/* Brand Header */}
        <div className="pt-8 pb-6 px-6 shrink-0 flex items-center gap-3 cursor-pointer" onClick={() => navigate(isAdmin ? '/admin/dashboard' : isHrmOnlyRole ? '/hrm/attendance' : isPharmacyMode ? '/pharmacy/dashboard' : isDentalClinic ? '/dental/dashboard' : '/dashboard')}>
          {systemLogo ? (
            <img src={systemLogo} alt={systemName} className="w-10 h-10 rounded-2xl object-contain bg-card border border-border p-1 shadow-sm shrink-0" />
          ) : (
            <div className="w-10 h-10 rounded-2xl bg-primary flex items-center justify-center shadow-lg shadow-primary/20 shrink-0">
              <Store size={20} className="text-primary-foreground" />
            </div>
          )}
          <div className="flex flex-col min-w-0">
            <span className="font-black text-xl tracking-tight text-foreground leading-none truncate">{systemName}</span>
            <span className="text-[10px] font-bold text-primary capitalize tracking-widest mt-1 leading-none">
              {isAdmin ? 'Admin Portal' : (isHrmStore || isHrmOnlyRole) ? 'HRM & Biometric' : isRestaurant ? 'Restaurant Pro' : isPharmacyMode ? 'Pharmacy & Dispensary' : isDentalClinic ? 'Dental Clinic' : 'POS System'}
            </span>
          </div>
        </div>

        {/* Store Selector */}
        {!isAdmin && (
          <div className="px-6 mb-4 relative z-20">
            <button
              type="button"
              onClick={() => {
                if (role === 'owner') {
                  openStoreSwitchModal();
                }
              }}
              className={`w-full flex items-center justify-between bg-card border border-border p-3 rounded-2xl transition-all shadow-sm ${role === 'owner' ? 'hover:shadow-md hover:border-primary/30 cursor-pointer' : 'cursor-default'}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {currentStore?.logo_url ? (
                  <img src={currentStore.logo_url} alt="" className="w-10 h-10 rounded-xl object-cover border border-border shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-muted/50 border border-border/50 flex items-center justify-center shrink-0">
                    <Store size={18} className="text-muted-foreground" />
                  </div>
                )}
                <div className="text-left min-w-0 flex flex-col justify-center">
                  <p className="text-sm font-black text-foreground truncate">{currentStore?.store_name || 'My Store'}</p>
                  <p className="text-[10px] font-bold text-muted-foreground capitalize tracking-widest truncate">{formatRoleLabel(role)}</p>
                </div>
              </div>
              {role === 'owner' && <ChevronsUpDown size={16} className="text-muted-foreground shrink-0" />}
            </button>
          </div>
        )}

        {/* Sync Status Badge */}
        <div className="px-6 mb-4 shrink-0">
          <OfflineSyncIndicator className="w-full justify-center py-1.5" />
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto pb-6 space-y-6 px-3">
          
          {isAdmin ? (
             <div className="space-y-1">
               <p className="text-[11px] font-bold text-muted-foreground capitalize tracking-widest px-4 mb-2">Admin Panel</p>
               <SidebarNavItem {...sharedNavProps} label="Dashboard" icon={LayoutDashboard} path="/admin/dashboard" />
               <SidebarNavItem {...sharedNavProps} label="Settings" icon={Settings} path="/admin/settings" />
               <SidebarNavItem {...sharedNavProps} label="Stores" icon={Store} path="/admin/stores" />
               <SidebarNavItem {...sharedNavProps} label="Business Models" icon={Briefcase} path="/admin/business-models" />
               <SidebarNavItem {...sharedNavProps} label="Licenses" icon={ShieldCheck} path="/admin/licenses" />
               <SidebarNavItem {...sharedNavProps} label="License Billing" icon={Receipt} path="/admin/license-billing" />
               <SidebarNavItem {...sharedNavProps} label="Audit History" icon={Clock} path="/admin/audit-history" />
               <SidebarNavItem {...sharedNavProps} label="Subscriptions" icon={CreditCard} path="/admin/subscriptions" />
               <SidebarNavItem {...sharedNavProps} label="Payments" icon={DollarSign} path="/admin/payments" />
               <SidebarNavItem {...sharedNavProps} label="Payment Accounts" icon={Wallet} path="/admin/payment-accounts" />
               <SidebarNavItem {...sharedNavProps} label="Users" icon={Users} path="/admin/users" />
               <SidebarNavItem {...sharedNavProps} label="Plans" icon={Layers} path="/admin/plans" />
               <SidebarNavItem {...sharedNavProps} label="Analytics" icon={BarChart3} path="/admin/analytics" />
               <SidebarNavItem {...sharedNavProps} label="Support" icon={HelpCircle} path="/admin/support" />
               <SidebarNavItem {...sharedNavProps} label="Exchange Rates" icon={ArrowLeftRight} path="/admin/exchange-rates" />
               <SidebarNavItem {...sharedNavProps} label="M-Pesa Config" icon={Smartphone} path="/admin/mpesa-settings" />
               <SidebarNavItem {...sharedNavProps} label="Global Audit Logs" icon={ShieldCheck} path="/admin/audit-logs" />
               <SidebarNavItem {...sharedNavProps} label="Announcements" icon={FileText} path="/admin/announcements" />
               <SidebarNavItem {...sharedNavProps} label="System Health" icon={Database} path="/admin/system-health" />
             </div>
          ) : (
            <>
              <div className="space-y-1">
                <p className="text-[11px] font-bold text-muted-foreground capitalize tracking-widest px-4 mb-3">
                  {(isHrmStore || isHrmOnlyRole) ? 'HRM & Attendance' : isRestaurant ? 'Restaurant' : isPharmacyMode ? 'Pharmacy' : isDentalClinic ? 'Clinical' : 'Main'}
                </p>
                {filteredMainNav.map(item => <SidebarNavItem key={item.path} {...sharedNavProps} {...item} />)}
              </div>
              {filteredModuleNav.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-muted-foreground capitalize tracking-widest px-4 mb-3">Modules</p>
                  {filteredModuleNav.map(item => <SidebarNavItem key={item.path} {...sharedNavProps} {...item} />)}
                </div>
              )}
              {filteredAccountingNav.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-muted-foreground capitalize tracking-widest px-4 mb-3">Accounting</p>
                  {filteredAccountingNav.map(item => <SidebarNavItem key={item.path} {...sharedNavProps} {...item} />)}
                </div>
              )}
              <div className="space-y-1">
                <p className="text-[11px] font-bold text-muted-foreground  capitalize tracking-widest px-4 mb-3">Settings</p>
                {filteredBottomNav.map(item => <SidebarNavItem key={item.path} {...sharedNavProps} {...item} />)}
              </div>
            </>
          )}
        </div>

        {/* Bottom User Actions */}
        <div className="p-4 shrink-0 border-t border-border bg-card">
           <div className="bg-muted/30 border border-border/50 rounded-2xl p-2 flex flex-col gap-1">
              <button onClick={() => navigate(isAdmin ? '/admin/settings' : '/profile')} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-card hover:shadow-sm transition-all border border-transparent hover:border-border">
                <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground border border-border/50 flex items-center justify-center shrink-0 shadow-sm">
                  {isAdmin ? <ShieldCheck size={16} /> : <User size={16} />}
                </div>
                <div className="flex-1 flex flex-col items-start min-w-0">
                  <span className="truncate w-full text-left text-sm font-bold text-foreground leading-tight">{displayUser?.full_name || 'User'}</span>
                  <span className="text-[10px] font-bold text-muted-foreground capitalize tracking-widest leading-tight">{formatRoleLabel(role)}</span>
                </div>
              </button>
              <div className="h-px bg-border/50 my-1 mx-2"></div>
              <button onClick={isAdmin ? adminLogout : logout} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl hover:bg-primary/10 text-primary transition-colors text-sm font-bold capitalize">
                <LogOut size={16} />
                <span>Sign Out</span>
              </button>
           </div>
        </div>
      </aside>

      {/* Store Switch Modal with Save + Are You Sure Confirmation */}
      {storeModalOpen && role === 'owner' && (
        <div
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setStoreModalOpen(false);
            setConfirmSwitchModal(false);
          }}
        >
          <div
            className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl overflow-hidden text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/20">
              <div>
                <h3 className="text-base font-bold text-foreground">
                  {confirmSwitchModal ? 'Confirm Store Switch' : 'Switch Store / Branch'}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {confirmSwitchModal
                    ? 'Confirm switching your active workspace'
                    : `Current: ${currentStore?.store_name || 'My Store'}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStoreModalOpen(false);
                  setConfirmSwitchModal(false);
                }}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X size={16} />
              </button>
            </div>

            {!confirmSwitchModal ? (
              <div className="p-5 space-y-4">
                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {stores.map((store) => {
                    const isSelected = store.id === pendingStoreId;
                    const isCurrent = store.id === currentStore?.id;
                    return (
                      <button
                        key={store.id}
                        type="button"
                        onClick={() => setPendingStoreId(store.id)}
                        className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl border text-left transition-all ${
                          isSelected
                            ? 'border-primary bg-primary/10 text-foreground shadow-sm'
                            : 'border-border bg-background hover:bg-muted/50 text-foreground'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm truncate">{store.store_name}</span>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-bold uppercase text-muted-foreground">
                                Active
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {(store.business_type || 'retail').replace(/_/g, ' ')}
                            {store.location ? ` · ${store.location}` : ''}
                          </p>
                        </div>
                        {isSelected && <Check size={16} className="text-primary shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setStoreModalOpen(false);
                    navigate('/create-store');
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold bg-muted/40 border border-border hover:bg-muted transition-colors text-foreground"
                >
                  <Plus size={14} /> <span>Add New Store</span>
                </button>

                <div className="flex gap-3 pt-2 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setStoreModalOpen(false)}
                    className="flex-1 py-2.5 rounded-xl bg-muted text-foreground text-sm font-bold hover:bg-accent"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!pendingStoreId || pendingStoreId === currentStore?.id}
                    onClick={() => setConfirmSwitchModal(true)}
                    className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const targetStore = stores.find((s) => s.id === pendingStoreId);
                return (
                  <div className="p-5 space-y-5">
                    <div className="bg-muted/30 border border-border rounded-xl p-4 text-sm">
                      <p className="font-bold text-foreground">
                        Are you sure you want to switch to {targetStore?.store_name || 'this store'}?
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Your active workspace and navigation will update to {targetStore?.store_name}.
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => setConfirmSwitchModal(false)}
                        className="flex-1 py-2.5 rounded-xl bg-muted text-foreground text-sm font-bold hover:bg-accent"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!targetStore) return;
                          setCurrentStore(targetStore);
                          setStoreModalOpen(false);
                          setConfirmSwitchModal(false);
                          const isDental =
                            targetStore.business_type === 'dental_clinic' ||
                            targetStore.business_type === 'dental';
                          const targetIsPharmacy = isPharmacyStore(targetStore);
                          const targetRoute = targetIsPharmacy
                            ? '/pharmacy/dashboard'
                            : isDental
                              ? '/dental/dashboard'
                              : targetStore.business_type === 'restaurant'
                                ? '/restaurant/dashboard'
                                : targetStore.business_type === 'hrm'
                                  ? '/hrm-dashboard'
                                  : '/dashboard';
                          navigate(targetRoute);
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90"
                      >
                        Yes
                      </button>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}
    </>
  );
}
