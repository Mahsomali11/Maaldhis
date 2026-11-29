import { useState, useEffect, useMemo } from 'react';
import { router } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import PageHeader from '@/components/PageHeader';
import CreatePrescriptionModal from '@/components/pharmacy/CreatePrescriptionModal';
import PrescriptionDocumentModal from '@/components/pharmacy/PrescriptionDocumentModal';
import {
  FileText, Plus, Search, Filter, CheckCircle2, Clock, Eye, ShoppingCart,
  Printer, User, Stethoscope, RefreshCw, Trash2, X, MessageSquare
} from 'lucide-react';
import {
  Prescription, PrescriptionItem, PharmacyMedicine, PharmacyUnit
} from '@/lib/pharmacy';
import { toast } from 'sonner';

export default function PrescriptionsPage() {
  const { currentStore } = useApp();
  const navigate = (url: string) => router.visit(url);

  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [prescriptionItems, setPrescriptionItems] = useState<PrescriptionItem[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [units, setUnits] = useState<PharmacyUnit[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'dispensed' | 'cancelled'>('all');

  // Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [viewingRx, setViewingRx] = useState<Prescription | null>(null);
  const [smsRx, setSmsRx] = useState<Prescription | null>(null);
  const [smsPhone, setSmsPhone] = useState('');
  const [smsType, setSmsType] = useState<'pickup' | 'refill'>('pickup');
  const [smsMessage, setSmsMessage] = useState('');
  const [sendingSms, setSendingSms] = useState(false);

  const openSmsModal = (rx: Prescription) => {
    const pt = patients.find(p => p.id === rx.patient_id);
    const phone = rx.patient_phone || pt?.phone || '';
    const defaultType: 'pickup' | 'refill' = rx.status === 'dispensed' ? 'refill' : 'pickup';
    const storeName = currentStore?.store_name || 'Pharmacy';
    const defaultMsg =
      defaultType === 'pickup'
        ? `Hello ${rx.patient_name}, your prescription ${rx.prescription_number} is ready for pickup at ${storeName}.`
        : `Hello ${rx.patient_name}, your medication refill for ${rx.prescription_number} is due soon at ${storeName}.`;
    setSmsRx(rx);
    setSmsPhone(phone);
    setSmsType(defaultType);
    setSmsMessage(defaultMsg);
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id || !smsRx) return;
    if (!smsPhone.trim()) {
      toast.error('Patient phone number is required to send SMS.');
      return;
    }
    setSendingSms(true);
    try {
      const csrf = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
      const res = await fetch('/api/pharmacy/sms-reminder', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-CSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          store_id: currentStore.id,
          patient_id: smsRx.patient_id || null,
          prescription_id: smsRx.id,
          recipient_name: smsRx.patient_name,
          phone: smsPhone.trim(),
          reminder_type: smsType,
          message: smsMessage.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message || json?.error || 'Failed to send SMS');
      toast.success(
        json.status === 'sent'
          ? `SMS reminder sent to ${smsPhone}!`
          : `SMS reminder logged & queued for ${smsPhone}.`
      );
      setSmsRx(null);
    } catch (err: any) {
      toast.error(err?.message || 'SMS reminder failed');
    } finally {
      setSendingSms(false);
    }
  };

  const loadData = async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [rxRes, itemRes, ptRes, docRes, medRes, unitRes] = await Promise.all([
        api.from('prescriptions').select('*').eq('store_id', currentStore.id).order('created_at', { ascending: false }),
        api.from('prescription_items').select('*'),
        api.from('patients').select('*').eq('store_id', currentStore.id),
        api.from('doctors').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_units').select('*').eq('store_id', currentStore.id),
      ]);

      if (rxRes.data) setPrescriptions(rxRes.data);
      if (itemRes.data) setPrescriptionItems(itemRes.data);
      if (ptRes.data) setPatients(ptRes.data);
      if (docRes.data) setDoctors(docRes.data);
      if (medRes.data) setMedicines(medRes.data);
      if (unitRes.data) setUnits(unitRes.data);
    } catch (err) {
      console.error('[PrescriptionsPage] Error loading data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentStore?.id]);

  const openNewRxModal = () => setShowCreateModal(true);

  const filteredRx = useMemo(() => {
    return prescriptions.filter(p => {
      const matchesSearch =
        p.prescription_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.patient_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.doctor_name && p.doctor_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (p.diagnosis && p.diagnosis.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [prescriptions, searchTerm, statusFilter]);

  return (
    <div className="min-h-screen bg-background pb-16">
      <PageHeader
        title="Prescriptions & Clinical Orders"
        rightAction={
          <div className="flex items-center gap-2">
            <button
              onClick={openNewRxModal}
              className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-emerald-700 transition-colors"
            >
              <Plus size={16} />
              <span>New Prescription</span>
            </button>
          </div>
        }
      />

      <div className="p-6 md:px-8 max-w-7xl mx-auto space-y-6 mt-4">
        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <input
              type="text"
              placeholder="Search Rx #, patient name, doctor, or diagnosis..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 h-11 rounded-xl border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto">
            {(['all', 'pending', 'dispensed', 'cancelled'] as const).map(f => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-all shrink-0 ${
                  statusFilter === f
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-card border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {f}
              </button>
            ))}

            <button
              onClick={loadData}
              className="p-2.5 h-9 w-9 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shadow-sm shrink-0"
              title="Refresh"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Prescriptions List */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs uppercase font-bold border-b border-border">
                <tr>
                  <th className="py-3 px-4">Rx Number</th>
                  <th className="py-3 px-4">Patient Name</th>
                  <th className="py-3 px-4">Prescribing Doctor</th>
                  <th className="py-3 px-4">Diagnosis / Indication</th>
                  <th className="py-3 px-4">Medications Count</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredRx.map((rx) => {
                  const items = prescriptionItems.filter(i => i.prescription_id === rx.id);

                  return (
                    <tr key={rx.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-sm text-purple-600 dark:text-purple-400">
                        {rx.prescription_number}
                        <p className="font-sans text-[11px] text-muted-foreground font-normal">
                          {rx.created_at ? new Date(rx.created_at).toLocaleDateString() : 'Today'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-foreground text-sm">{rx.patient_name}</p>
                        {rx.patient_phone && (
                          <p className="text-xs text-muted-foreground">{rx.patient_phone}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-foreground">
                        {rx.doctor_name ? `Dr. ${rx.doctor_name}` : 'Clinic Physician'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted-foreground">
                        {rx.diagnosis || 'General Prescription'}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-foreground">
                        {items.length} {items.length === 1 ? 'item' : 'items'}
                      </td>
                      <td className="py-3.5 px-4">
                        {rx.status === 'dispensed' ? (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1">
                            <CheckCircle2 size={12} />
                            <span>Dispensed</span>
                          </span>
                        ) : rx.status === 'partially_dispensed' ? (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 inline-flex items-center gap-1">
                            <Clock size={12} />
                            <span>Partially Dispensed</span>
                          </span>
                        ) : rx.status === 'cancelled' ? (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-muted text-muted-foreground">
                            Cancelled
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 inline-flex items-center gap-1">
                            <Clock size={12} />
                            <span>Pending Dispense</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openSmsModal(rx)}
                            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-primary"
                            title="Send SMS Pickup / Refill Reminder"
                          >
                            <MessageSquare size={16} />
                          </button>
                          <button
                            onClick={() => setViewingRx(rx)}
                            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                            title="View Prescription Details"
                          >
                            <Eye size={16} />
                          </button>
                          {(rx.status === 'pending' || rx.status === 'partially_dispensed') && (
                            <button
                              onClick={() => navigate(`/pharmacy/pos?rxId=${rx.id}`)}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm flex items-center gap-1"
                            >
                              <ShoppingCart size={13} />
                              <span>{rx.status === 'partially_dispensed' ? 'Dispense Remaining' : 'Dispense'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredRx.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground">
                      <FileText size={32} className="mx-auto mb-2 opacity-40" />
                      <p className="font-bold text-sm">No prescriptions found</p>
                      <p className="text-xs mt-1">Generate a digital prescription for a patient to populate the queue.</p>
                      <button
                        onClick={openNewRxModal}
                        className="mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm inline-flex items-center gap-1.5"
                      >
                        <Plus size={14} />
                        <span>Create Prescription</span>
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Official International Rx Prescription Modal & Print Sheet */}
      {viewingRx && (
        <PrescriptionDocumentModal
          open={Boolean(viewingRx)}
          prescription={viewingRx}
          items={prescriptionItems.filter(i => i.prescription_id === viewingRx.id)}
          store={currentStore}
          patient={patients.find(p => p.id === viewingRx.patient_id) || null}
          doctor={doctors.find(d => d.id === viewingRx.doctor_id) || null}
          onClose={() => setViewingRx(null)}
          onDispense={(rx) => {
            setViewingRx(null);
            navigate(`/pharmacy/pos?rxId=${rx.id}`);
          }}
        />
      )}

      {currentStore?.id && (
        <CreatePrescriptionModal
          open={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          storeId={currentStore.id}
          patients={patients}
          doctors={doctors}
          medicines={medicines}
          units={units}
          onPatientCreated={(newPt) => setPatients(prev => [newPt, ...prev])}
          onSuccess={(rx, opts) => {
            setShowCreateModal(false);
            if (opts?.openPos) {
              navigate(`/pharmacy/pos?rxId=${rx.id}`);
            } else {
              loadData();
            }
          }}
        />
      )}

      {/* SMS Pickup / Refill Reminder Modal */}
      {smsRx && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <form
            onSubmit={handleSendSms}
            className="bg-card border border-border rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare size={18} className="text-primary" />
                <h3 className="font-black text-base text-foreground">SMS Pickup / Refill Reminder</h3>
              </div>
              <button type="button" onClick={() => setSmsRx(null)} className="p-1 rounded-lg hover:bg-muted">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex gap-2">
                {[
                  { id: 'pickup', label: 'Pickup Ready' },
                  { id: 'refill', label: 'Refill Due' },
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      const nextType = t.id as 'pickup' | 'refill';
                      setSmsType(nextType);
                      const storeName = currentStore?.store_name || 'Pharmacy';
                      setSmsMessage(
                        nextType === 'pickup'
                          ? `Hello ${smsRx.patient_name}, your prescription ${smsRx.prescription_number} is ready for pickup at ${storeName}.`
                          : `Hello ${smsRx.patient_name}, your medication refill for ${smsRx.prescription_number} is due soon at ${storeName}.`
                      );
                    }}
                    className={`flex-1 py-2 rounded-xl border font-bold ${
                      smsType === t.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1">
                <label className="font-bold text-muted-foreground">Patient Phone *</label>
                <input
                  type="text"
                  required
                  value={smsPhone}
                  onChange={e => setSmsPhone(e.target.value)}
                  placeholder="+252..."
                  className="w-full px-3 h-9 rounded-xl border border-input bg-background font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-muted-foreground">SMS Message *</label>
                <textarea
                  rows={3}
                  required
                  value={smsMessage}
                  onChange={e => setSmsMessage(e.target.value)}
                  className="w-full p-3 rounded-xl border border-input bg-background text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button type="button" onClick={() => setSmsRx(null)} className="px-4 py-2 rounded-xl bg-muted font-bold text-xs">
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingSms}
                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs disabled:opacity-50"
              >
                {sendingSms ? 'Sending...' : 'Send SMS Reminder'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

