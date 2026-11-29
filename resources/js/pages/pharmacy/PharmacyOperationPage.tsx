import { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import PageHeader from '@/components/PageHeader';
import PharmacyOperationsPanel from '@/components/pharmacy/PharmacyOperationsPanel';
import ConnectionStatusBadge from '@/components/pharmacy/ConnectionStatusBadge';
import type { PharmacyMedicine, PharmacyBatch } from '@/lib/pharmacy';

interface PharmacyOperationPageProps {
  section: 'reconciliation' | 'controlled' | 'transfers' | 'writeoffs' | 'shift';
  title: string;
}

export default function PharmacyOperationPage({ section, title }: PharmacyOperationPageProps) {
  const { currentStore, formatCurrency, refreshData } = useApp();
  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [batches, setBatches] = useState<PharmacyBatch[]>([]);

  const loadData = async () => {
    if (!currentStore?.id) return;
    try {
      const [medRes, batchRes] = await Promise.all([
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_batches').select('*').eq('store_id', currentStore.id).order('expiry_date', { ascending: true }),
      ]);
      if (medRes.data) setMedicines(medRes.data);
      if (batchRes.data) setBatches(batchRes.data);
    } catch (err) {
      console.error('[Pharmacy Operation Page] Failed to load data:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentStore?.id]);

  return (
    <div className="min-h-screen bg-background pb-12">
      <PageHeader title={title} rightAction={<ConnectionStatusBadge />} />
      <div className="p-4 md:p-6 max-w-[1600px] mx-auto mt-2">
        {currentStore?.id && (
          <PharmacyOperationsPanel
            storeId={currentStore.id}
            medicines={medicines}
            batches={batches}
            formatCurrency={formatCurrency}
            section={section}
            onStockChanged={() => {
              loadData();
              try { refreshData(); } catch {}
            }}
          />
        )}
      </div>
    </div>
  );
}

