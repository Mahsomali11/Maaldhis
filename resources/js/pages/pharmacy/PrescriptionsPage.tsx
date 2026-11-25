import { useState, useEffect, useMemo } from 'react';
import { router } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import PageHeader from '@/components/PageHeader';
import CreatePrescriptionModal from '@/components/pharmacy/CreatePrescriptionModal';
import {
  FileText, Plus, Search, Filter, CheckCircle2, Clock, Eye, ShoppingCart,
  Printer, User, Stethoscope, RefreshCw, Trash2, X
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
                            onClick={() => setViewingRx(rx)}
                            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                            title="View Prescription Details"
                          >
                            <Eye size={16} />
                          </button>
                          {rx.status === 'pending' && (
                            <button
                              onClick={() => navigate(`/pharmacy/pos?rxId=${rx.id}`)}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm flex items-center gap-1"
                            >
                              <ShoppingCart size={13} />
                              <span>Dispense</span>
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

      {/* View Prescription Modal */}
      {viewingRx && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div>
                <span className="font-mono text-xs font-bold text-purple-600 dark:text-purple-400">
                  {viewingRx.prescription_number}
                </span>
                <h3 className="text-lg font-black text-foreground">Digital Prescription Slip</h3>
              </div>
              <button
                onClick={() => setViewingRx(null)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs bg-muted/20 p-4 rounded-2xl border border-border">
              <div>
                <p className="text-muted-foreground font-semibold">Patient Name</p>
                <p className="font-bold text-sm text-foreground">{viewingRx.patient_name}</p>
                {viewingRx.patient_phone && <p className="text-muted-foreground">{viewingRx.patient_phone}</p>}
              </div>
              <div>
                <p className="text-muted-foreground font-semibold">Prescribing Doctor</p>
                <p className="font-bold text-sm text-foreground">Dr. {viewingRx.doctor_name || 'Clinic Physician'}</p>
                <p className="text-muted-foreground">{viewingRx.diagnosis || 'Clinical Diagnosis'}</p>
              </div>
            </div>

            {/* Prescribed Items */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Medications Ordered</h4>
              <div className="divide-y divide-border border border-border rounded-2xl overflow-hidden">
                {prescriptionItems.filter(i => i.prescription_id === viewingRx.id).map((item, idx) => (
                  <div key={item.id || idx} className="p-3 bg-card flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-foreground text-sm">{item.medicine_name}</p>
                      {item.generic_name && <p className="text-muted-foreground italic text-[11px]">{item.generic_name}</p>}
                      <p className="text-muted-foreground mt-0.5">
                        <span className="font-semibold text-foreground">{item.dosage}</span> &bull; {item.frequency} for {item.duration}
                      </p>
                      {item.instructions && (
                        <p className="text-emerald-600 dark:text-emerald-400 font-medium text-[11px] mt-0.5">
                          Directions: {item.instructions}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="font-black text-sm text-foreground">Qty: {item.quantity}</span>
                      <p className="text-muted-foreground text-[11px]">{item.unit_name}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl text-xs font-bold border border-border hover:bg-muted text-foreground flex items-center gap-1.5"
              >
                <Printer size={14} />
                <span>Print Slip</span>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setViewingRx(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-muted text-foreground"
                >
                  Close
                </button>
                {viewingRx.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewingRx(null);
                      navigate(`/pharmacy/pos?rxId=${viewingRx.id}`);
                    }}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md flex items-center gap-1.5"
                  >
                    <ShoppingCart size={14} />
                    <span>Proceed to Dispense</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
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
    </div>
  );
}

