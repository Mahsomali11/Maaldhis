import { useApp } from '@/context/AppContext';
import type { FeatureKey } from '@/lib/features';

export function useFeatureAccess() {
  const { storeFeatures, isLicenseActive, licenseStatus, currentStore } = useApp();

  const hasFeature = (key: FeatureKey): boolean => {
    // Note: License active status is now handled separately by isLicenseActive flag.
    // hasFeature STRICTLY checks if a feature is included in the plan.
    // If no license or offline/fallback active status is loaded and no feature restrictions are defined, allow access
    if (
      !licenseStatus ||
      licenseStatus.status === 'none' ||
      licenseStatus.plan_name === 'None' ||
      licenseStatus.plan_name === 'Free' ||
      licenseStatus.plan_name === 'Offline Active'
    ) {
       if (!storeFeatures || Object.keys(storeFeatures).length === 0) return true;
    }

    // For Dental Clinic stores, dental module features are enabled by default unless explicitly set to false
    if (
      currentStore?.business_type === 'dental_clinic' &&
      (key === 'dental_patients' || key === 'dental_appointments' || key === 'dental_charting' || key === 'dental_billing' || key === 'dental_catalog' || key === 'purchases' || key === 'suppliers')
    ) {
      return storeFeatures?.[key] !== false;
    }

    // For Pharmacy stores, core pharmacy modules are enabled unless explicitly disabled in plan
    const isPharmacy =
      currentStore?.business_type === 'pharmacy' ||
      (currentStore?.business_type !== 'dental_clinic' && Boolean(currentStore?.has_pharmacy_module));
    const pharmacyKeys: FeatureKey[] = [
      'pharmacy_dashboard',
      'pharmacy_pos',
      'pharmacy_medicines',
      'pharmacy_batches',
      'pharmacy_prescriptions',
      'pharmacy_patients',
      'pharmacy_doctors',
      'purchases',
      'suppliers',
    ];
    if (isPharmacy && pharmacyKeys.includes(key)) {
      return storeFeatures?.[key] !== false;
    }
    
    return storeFeatures?.[key] === true;
  };

  return { hasFeature, storeFeatures };
}
