import { ReactNode, useState, useEffect } from 'react';
import DesktopSidebar, { isPharmacyStore } from './DesktopSidebar';
import LicenseExpiryBanner from './LicenseExpiryBanner';
import OfflineSyncIndicator from './OfflineSyncIndicator';
import ErrorBoundary from './ErrorBoundary';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useApp } from '@/context/AppContext';
import { Menu, X, Store, WifiOff } from 'lucide-react';
import { usePage, router } from '@inertiajs/react';
import { toast } from 'sonner';
import { ROUTE_FEATURE_MAP } from '@/lib/features';
import { useFeatureAccess } from '@/hooks/useFeatureAccess';
import { useSystemBranding } from '@/hooks/usePlatformName';

interface DesktopLayoutProps {
  children: ReactNode;
}

export default function DesktopLayout({ children }: DesktopLayoutProps) {
  const { licenseStatus, storeFeatures, isLicenseActive, user, currentStore } = useApp();
  const { url, props } = usePage<any>();
  const { hasFeature } = useFeatureAccess();
  const { systemName, systemLogo } = useSystemBranding();
  const { isOnline, pendingCount } = useOfflineSync();
  const daysRemaining = licenseStatus?.days_remaining ?? 999;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pageAuthUser = props?.auth?.user;
  const hasAssignedStore = Boolean(pageAuthUser?.assigned_store_id || user?.assigned_store_id);
  const isPlatformSuperAdmin = Boolean(
    pageAuthUser?.is_super_admin === true ||
    pageAuthUser?.is_admin === true ||
    pageAuthUser?.role === 'super_admin' ||
    (typeof pageAuthUser?.admin_role === 'string' && pageAuthUser.admin_role.trim().length > 0)
  ) && !hasAssignedStore;

  // Show server flash errors if redirected by role or store guards
  useEffect(() => {
    const flashError = props?.flash?.error;
    if (flashError) {
      toast.error(String(flashError));
    }
  }, [props?.flash?.error]);

  // Enforce strict portal, role, and business_type boundaries on the frontend
  useEffect(() => {
    const path = url.split('?')[0];
    const guestAllowed = ['/login', '/signup', '/reset-password', '/admin/login'];
    const isOnlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
    if ((!pageAuthUser && isOnlineNow) || (!pageAuthUser && !user)) {
      if (!guestAllowed.includes(path) && !path.startsWith('/menu/')) {
        if (isOnlineNow) {
          try { localStorage.removeItem('cached_auth_user'); } catch {}
        }
        window.location.replace(path.startsWith('/admin') ? '/admin/login' : '/login');
      }
      return;
    }
    if (path.startsWith('/admin') && path !== '/admin/login' && !isPlatformSuperAdmin && (pageAuthUser || user)) {
      router.visit('/dashboard');
      return;
    }
    if (!path.startsWith('/admin') && isPlatformSuperAdmin) {
      router.visit('/admin/dashboard');
      return;
    }

    if (!isPlatformSuperAdmin && currentStore) {
      const bType = currentStore.business_type;
      const isDental = bType === 'dental_clinic' || bType === 'dental';
      const isPharmacy = isPharmacyStore(currentStore);
      const isHrm = bType === 'hrm';
      const isRestaurant = bType === 'restaurant';
      const landing = isPharmacy
        ? '/pharmacy/dashboard'
        : isDental
          ? '/dental/dashboard'
          : isRestaurant
            ? '/restaurant/dashboard'
            : '/dashboard';
      const role = String(pageAuthUser?.role || user?.role || 'owner').toLowerCase();
      const isStoreAdmin = ['owner', 'admin', 'clinic_admin', 'pharmacy_manager'].includes(role);
      const isHrmOnlyRole = ['hr_manager', 'hrm_officer', 'hrm_staff'].includes(role);

      // Strict HRM-only staff role boundary on any store
      if (isHrmOnlyRole) {
        const hrmAllowed = [
          '/hrm/attendance',
          '/hrm-attendance',
          '/attendance',
          '/hrm/employees',
          '/hrm/departments',
          '/hrm/shifts',
          '/hrm/leaves',
          '/hrm/devices',
          '/profile',
          '/help',
          '/learning-center',
        ];
        const allowed = hrmAllowed.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
        if (!allowed) {
          toast.error('Access denied: your account is scoped to HRM & Attendance only.');
          router.visit('/hrm/attendance');
          return;
        }
        return;
      }

      // Role checks
      if (['/staff-accounts', '/payment-accounts', '/store-edit', '/preferences'].includes(path) && !isStoreAdmin) {
        toast.error('Access denied: administrator permissions required.');
        router.visit(landing);
        return;
      }
      if (path.startsWith('/accounting/') && !isStoreAdmin && role !== 'accountant') {
        toast.error('Access denied: accounting permissions required.');
        router.visit(landing);
        return;
      }

      // Business type boundaries
      const matchesPrefix = (prefixes: string[]) =>
        prefixes.some((prefix) => path === prefix || path.startsWith(prefix + '/') || (prefix.endsWith('-') && path.startsWith(prefix)));

      if (isHrm) {
        const blockedForHrm = ['/start-sale', '/pos', '/sale', '/inventory', '/categories', '/sales-report', '/stock-report', '/stock-transfers', '/purchases', '/suppliers', '/customers', '/credit-record', '/returns', '/receipt-history', '/expenses', '/cash-flow', '/payment-accounts', '/dental', '/dental-', '/patients', '/appointments', '/doctors', '/pharmacy', '/restaurant'];
        if (matchesPrefix(blockedForHrm) || path.startsWith('/accounting/')) {
          router.visit('/dashboard');
          return;
        }
      } else if (isPharmacy) {
        const blockedForPharmacy = ['/start-sale', '/pos', '/sale', '/inventory', '/categories', '/stock-report', '/dental', '/dental-', '/patients', '/appointments', '/doctors', '/restaurant'];
        if (matchesPrefix(blockedForPharmacy)) {
          router.visit('/pharmacy/dashboard');
          return;
        }
      } else if (isDental) {
        const blockedForDental = ['/start-sale', '/pos', '/sale', '/inventory', '/categories', '/stock-report', '/pharmacy', '/restaurant'];
        if (matchesPrefix(blockedForDental)) {
          router.visit('/dental/dashboard');
          return;
        }
      } else if (isRestaurant) {
        const blockedForRestaurant = ['/dental', '/dental-', '/patients', '/appointments', '/doctors', '/pharmacy'];
        if (matchesPrefix(blockedForRestaurant)) {
          router.visit('/restaurant/dashboard');
          return;
        }
      } else {
        // Retail / Wholesale / Standard stores must never remain on Dental, Pharmacy, or Restaurant clinical routes
        const blockedForRetail = ['/dental', '/dental-', '/patients', '/appointments', '/doctors', '/pharmacy', '/restaurant'];
        if (matchesPrefix(blockedForRetail)) {
          router.visit('/dashboard');
          return;
        }
      }
    }
  }, [url, isPlatformSuperAdmin, pageAuthUser, user, currentStore]);

  // Check license & feature access
  useEffect(() => {
    // Check if we are fully loaded
    if (!licenseStatus || !currentStore || isPlatformSuperAdmin) return;

    const path = url.split('?')[0];
    const licenseBypassPaths = ['/upgrade', '/license-blocked', '/create-store', '/select-store', '/profile', '/help', '/learning-center'];
    if (licenseBypassPaths.includes(path)) return;

    if (!isLicenseActive) {
      router.visit('/license-blocked');
      return;
    }

    const isPharmacyPath = path === '/pharmacy' || path.startsWith('/pharmacy/');
    const isDentalPath = path.startsWith('/dental/') || path.startsWith('/dental-') || ['/patients', '/appointments', '/doctors'].includes(path);
    const currentIsPharmacy = isPharmacyStore(currentStore);
    const currentIsDental = currentStore?.business_type === 'dental_clinic' || currentStore?.business_type === 'dental';
    const currentIsHrm = currentStore?.business_type === 'hrm';
    // Skip route-feature redirect while switching stores across business modes (server guard handles URL mismatches)
    if (currentIsHrm || (isPharmacyPath && !currentIsPharmacy) || (isDentalPath && !currentIsDental)) {
      return;
    }

    const requiredFeature = ROUTE_FEATURE_MAP[path];

    if (requiredFeature && !hasFeature(requiredFeature)) {
      router.visit('/upgrade');
    }
  }, [url, currentStore, licenseStatus, storeFeatures, isLicenseActive, hasFeature, isPlatformSuperAdmin]);

  // Close mobile menu when url changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [url]);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  return (
    <div className="flex flex-col lg:flex-row h-screen w-full bg-[#F8F9FA] dark:bg-background overflow-hidden relative">

      {/* Desktop Sidebar (Hidden on mobile) */}
      <div className="hidden lg:block h-full z-20 shrink-0 shadow-2xl shadow-black/5">
        <DesktopSidebar />
      </div>

      {/* Mobile Top Bar */}
      <div className="lg:hidden flex items-center justify-between bg-card border-b border-border px-4 py-3 z-30 shrink-0 shadow-sm relative">
        <div className="flex items-center gap-2.5 min-w-0">
          {systemLogo ? (
            <img src={systemLogo} alt={systemName} className="w-8 h-8 rounded-lg object-contain bg-card border border-border p-0.5 shrink-0" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-inner shrink-0">
              <Store size={14} className="text-primary-foreground" />
            </div>
          )}
          <div className="font-black text-lg text-foreground tracking-tight leading-none truncate">{systemName}</div>
        </div>
        <div className="flex items-center gap-2">
          <OfflineSyncIndicator compact={true} />
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="w-10 h-10 rounded-xl bg-muted text-foreground flex items-center justify-center hover:bg-primary hover:text-primary-foreground transition-all shadow-sm"
          >
            <Menu size={20} />
          </button>
        </div>
      </div>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[100] lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-[300px] max-w-[85vw] flex-col bg-background h-full shadow-2xl animate-in slide-in-from-left duration-300">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-4 w-10 h-10 rounded-xl bg-muted/50 border border-border/50 text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center transition-colors z-50 shadow-sm"
            >
              <X size={20} />
            </button>
            <div className="h-full overflow-y-auto">
              <DesktopSidebar isMobile={true} />
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col overflow-y-auto">
        {!isOnline && (
          <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center justify-center gap-2 shrink-0">
            <WifiOff size={14} className="animate-pulse shrink-0" />
            <span>Working in Offline Mode. All operations are cached locally and will synchronize automatically when connection is restored.</span>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-black">
                {pendingCount} queued
              </span>
            )}
          </div>
        )}


        {licenseStatus?.status === 'active' && daysRemaining <= 7 && (
          <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-6 pb-2 shrink-0">
            <LicenseExpiryBanner
              daysRemaining={daysRemaining}
              expiryDate={licenseStatus.expiry_date}
            />
          </div>
        )}
        <div className="flex-1 flex flex-col min-h-0 pb-8">
          <ErrorBoundary key={`${currentStore?.id || 'none'}:${url.split('?')[0]}`}>
            {children}
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
}
