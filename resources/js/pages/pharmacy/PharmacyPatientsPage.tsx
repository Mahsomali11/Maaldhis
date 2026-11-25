import { useState, useEffect, useCallback, useMemo } from 'react';
import { router } from '@inertiajs/react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import CreatePrescriptionModal from '@/components/pharmacy/CreatePrescriptionModal';
import type { Patient, Doctor } from '@/types';
import type {
  Prescription,
  PrescriptionItem,
  PharmacyMedicine,
  PharmacyUnit,
  PharmacySale,
  PharmacySaleItem,
} from '@/lib/pharmacy';
import { toast } from 'sonner';
import {
  Users, Plus, Search, Phone, Mail, MapPin, AlertTriangle, Edit2, Trash2,
  HeartPulse, Stethoscope, FileText, X, User, ShoppingCart, Clock,
  CheckCircle2, CreditCard, RefreshCw, Activity
} from 'lucide-react';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function PharmacyPatientsPage() {
  const { currentStore, formatCurrency, customerDebts, customers } = useApp();
  const navigate = (url: string) => router.visit(url);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [prescriptionItems, setPrescriptionItems] = useState<PrescriptionItem[]>([]);
  const [pharmacySales, setPharmacySales] = useState<PharmacySale[]>([]);
  const [pharmacySaleItems, setPharmacySaleItems] = useState<PharmacySaleItem[]>([]);
  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [units, setUnits] = useState<PharmacyUnit[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'allergies' | 'pending_rx' | 'credit'>('all');

  // Patient Form Modal
  const [showModal, setShowModal] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    gender: 'Male',
    age: '',
    date_of_birth: '',
    blood_group: '',
    address: '',
    allergies: '',
    primary_diagnosis: '',
    assigned_doctor_id: '',
    assigned_doctor_name: '',
    medical_history: '',
    notes: '',
  });

  // Patient History Drawer Modal
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [historyTab, setHistoryTab] = useState<'rx' | 'sales'>('rx');
  const [diagDraft, setDiagDraft] = useState('');
  const [diagDoctorId, setDiagDoctorId] = useState('');
  const [savingDiag, setSavingDiag] = useState(false);

  // Create Prescription Modal
  const [showRxModal, setShowRxModal] = useState(false);
  const [rxPatientId, setRxPatientId] = useState('');
  const [rxDiagnosis, setRxDiagnosis] = useState('');

  const loadData = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [ptRes, docRes, rxRes, rxItemRes, salesRes, saleItemsRes, medRes, unitRes] = await Promise.all([
        api.from('patients').select('*').eq('store_id', currentStore.id).order('created_at', { ascending: false }),
        api.from('doctors').select('*').eq('store_id', currentStore.id).order('name', { ascending: true }),
        api.from('prescriptions').select('*').eq('store_id', currentStore.id).order('created_at', { ascending: false }),
        api.from('prescription_items').select('*'),
        api.from('pharmacy_sales').select('*').eq('store_id', currentStore.id).order('created_at', { ascending: false }),
        api.from('pharmacy_sale_items').select('*'),
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_units').select('*').eq('store_id', currentStore.id),
      ]);

      if (ptRes.data) setPatients(ptRes.data as Patient[]);
      if (docRes.data) setDoctors(docRes.data as Doctor[]);
      if (rxRes.data) setPrescriptions(rxRes.data as Prescription[]);
      if (rxItemRes.data) setPrescriptionItems(rxItemRes.data as PrescriptionItem[]);
      if (salesRes.data) setPharmacySales(salesRes.data as PharmacySale[]);
      if (saleItemsRes.data) setPharmacySaleItems(saleItemsRes.data as PharmacySaleItem[]);
      if (medRes.data) setMedicines(medRes.data as PharmacyMedicine[]);
      if (unitRes.data) setUnits(unitRes.data as PharmacyUnit[]);
    } catch (err) {
      console.error('[PharmacyPatientsPage] Failed to load data:', err);
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep selectedPatient synced if updated
  useEffect(() => {
    if (!selectedPatient) return;
    const latest = patients.find(p => p.id === selectedPatient.id);
    if (latest) {
      setSelectedPatient(latest);
      setDiagDraft(latest.primary_diagnosis || '');
      setDiagDoctorId(latest.assigned_doctor_id || '');
    }
  }, [patients]);

  const storeCustomerDebts = useMemo(
    () => (customerDebts || []).filter(d => d.store_id === currentStore?.id && d.status !== 'paid' && Number(d.balance_amount) > 0),
    [customerDebts, currentStore?.id]
  );

  const storeCustomers = useMemo(
    () => (customers || []).filter(c => c.store_id === currentStore?.id),
    [customers, currentStore?.id]
  );

  const getPatientRxList = useCallback(
    (patient: Patient) => {
      const pName = (patient.full_name || '').trim().toLowerCase();
      return prescriptions.filter(
        rx => rx.patient_id === patient.id || (pName && (rx.patient_name || '').trim().toLowerCase() === pName)
      );
    },
    [prescriptions]
  );

  const getPatientSalesList = useCallback(
    (patient: Patient) => {
      const pName = (patient.full_name || '').trim().toLowerCase();
      return pharmacySales.filter(
        s => s.patient_id === patient.id || (pName && (s.patient_name || '').trim().toLowerCase() === pName)
      );
    },
    [pharmacySales]
  );

  const getPatientDebtBalance = useCallback(
    (patient: Patient) => {
      const pName = (patient.full_name || '').trim().toLowerCase();
      const pPhone = (patient.phone || '').trim();
      const matchedCustomerIds = new Set(
        storeCustomers
          .filter(c => (pPhone && c.phone === pPhone) || (pName && c.name.trim().toLowerCase() === pName))
          .map(c => c.id)
      );

      const debtSum = storeCustomerDebts
        .filter(d => matchedCustomerIds.has(d.customer_id) || (pName && (d.customer_name || '').trim().toLowerCase() === pName))
        .reduce((sum, d) => sum + Number(d.balance_amount || 0), 0);

      // Include any unpaid pharmacy_sales balance not already reflected in customer_debts
      if (debtSum > 0) return debtSum;
      return getPatientSalesList(patient).reduce((sum, s) => sum + Math.max(0, Number(s.balance_amount || 0)), 0);
    },
    [storeCustomers, storeCustomerDebts, getPatientSalesList]
  );

  const totalPendingRxCount = useMemo(
    () => prescriptions.filter(rx => rx.status === 'pending').length,
    [prescriptions]
  );

  const totalCreditOutstanding = useMemo(
    () => patients.reduce((acc, pt) => acc + getPatientDebtBalance(pt), 0),
    [patients, getPatientDebtBalance]
  );

  const filteredPatients = useMemo(() => {
    const q = search.toLowerCase().trim();
    return patients.filter(p => {
      const matchesQuery =
        !q ||
        p.full_name?.toLowerCase().includes(q) ||
        p.phone?.toLowerCase().includes(q) ||
        p.patient_code?.toLowerCase().includes(q) ||
        p.allergies?.toLowerCase().includes(q) ||
        p.primary_diagnosis?.toLowerCase().includes(q);

      if (!matchesQuery) return false;
      if (filterMode === 'allergies') return Boolean(p.allergies && p.allergies.trim().length > 0);
      if (filterMode === 'pending_rx') return getPatientRxList(p).some(r => r.status === 'pending');
      if (filterMode === 'credit') return getPatientDebtBalance(p) > 0;
      return true;
    });
  }, [patients, search, filterMode, getPatientRxList, getPatientDebtBalance]);

  const openAddModal = () => {
    setEditingPatient(null);
    setForm({
      full_name: '',
      phone: '',
      email: '',
      gender: 'Male',
      age: '',
      date_of_birth: '',
      blood_group: '',
      address: '',
      allergies: '',
      primary_diagnosis: '',
      assigned_doctor_id: doctors[0]?.id || '',
      assigned_doctor_name: doctors[0]?.name || '',
      medical_history: '',
      notes: '',
    });
    setShowModal(true);
  };

  const openEditModal = (patient: Patient) => {
    setEditingPatient(patient);
    setForm({
      full_name: patient.full_name || '',
      phone: patient.phone || '',
      email: patient.email || '',
      gender: patient.gender || 'Male',
      age: patient.age != null ? String(patient.age) : '',
      date_of_birth: patient.date_of_birth ? String(patient.date_of_birth).split('T')[0] : '',
      blood_group: patient.blood_group || '',
      address: patient.address || '',
      allergies: patient.allergies || '',
      primary_diagnosis: patient.primary_diagnosis || '',
      assigned_doctor_id: patient.assigned_doctor_id || '',
      assigned_doctor_name: patient.assigned_doctor_name || '',
      medical_history: patient.medical_history || '',
      notes: patient.notes || '',
    });
    setShowModal(true);
  };

  const openPatientDrawer = (patient: Patient) => {
    setSelectedPatient(patient);
    setDiagDraft(patient.primary_diagnosis || '');
    setDiagDoctorId(patient.assigned_doctor_id || doctors[0]?.id || '');
    setHistoryTab('rx');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id) return;
    if (!form.full_name.trim()) {
      toast.error('Patient full name is required');
      return;
    }

    const chosenDoc = doctors.find(d => d.id === form.assigned_doctor_id);
    setSaving(true);
    try {
      const payload = {
        store_id: currentStore.id,
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        gender: form.gender,
        age: form.age ? parseInt(form.age, 10) : null,
        date_of_birth: form.date_of_birth || null,
        blood_group: form.blood_group || null,
        address: form.address.trim(),
        allergies: form.allergies.trim(),
        primary_diagnosis: form.primary_diagnosis.trim() || null,
        assigned_doctor_id: chosenDoc?.id || form.assigned_doctor_id || null,
        assigned_doctor_name: chosenDoc?.name || form.assigned_doctor_name.trim() || null,
        medical_history: form.medical_history.trim(),
        notes: form.notes.trim(),
      };

      if (editingPatient) {
        const { error } = await api.from('patients').update(payload as any).eq('id', editingPatient.id);
        if (error) throw error;
        toast.success('Patient record updated');
      } else {
        const code = `PT-${String(patients.length + 1).padStart(4, '0')}`;
        const { error } = await api.from('patients').insert({ ...payload, patient_code: code } as any);
        if (error) throw error;

        // Non-blocking customer mirror for POS credit compatibility
        try {
          await api.from('customers').insert({
            store_id: currentStore.id,
            customer_code: `C-${Math.floor(1000 + Math.random() * 9000)}`,
            name: payload.full_name,
            phone: payload.phone || '',
            address: payload.address || '',
          });
        } catch {
          // Non-blocking
        }
        toast.success('Pharmacy patient registered successfully');
      }

      setShowModal(false);
      await loadData();
    } catch (err: any) {
      toast.error('Failed to save patient: ' + (err?.message || 'Error'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInlineDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    setSavingDiag(true);
    try {
      const chosenDoc = doctors.find(d => d.id === diagDoctorId);
      const { error } = await api
        .from('patients')
        .update({
          primary_diagnosis: diagDraft.trim() || null,
          assigned_doctor_id: chosenDoc?.id || null,
          assigned_doctor_name: chosenDoc?.name || selectedPatient.assigned_doctor_name || null,
        } as any)
        .eq('id', selectedPatient.id);

      if (error) throw error;
      toast.success('Diagnosis & attending clinician updated');
      await loadData();
    } catch (err: any) {
      toast.error('Failed to update diagnosis: ' + (err?.message || 'Error'));
    } finally {
      setSavingDiag(false);
    }
  };

  const handleDelete = async (patient: Patient) => {
    if (!confirm(`Delete patient record for "${patient.full_name}"?`)) return;
    const { error } = await api.from('patients').delete().eq('id', patient.id);
    if (error) {
      toast.error('Failed to delete patient');
    } else {
      toast.success('Patient record deleted');
      if (selectedPatient?.id === patient.id) setSelectedPatient(null);
      loadData();
    }
  };

  const openPrescriptionForPatient = (patient: Patient) => {
    setRxPatientId(patient.id);
    setRxDiagnosis(patient.primary_diagnosis || '');
    setShowRxModal(true);
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Pharmacy Patients & Clinical History"
        rightAction={
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setRxPatientId('');
                setRxDiagnosis('');
                setShowRxModal(true);
              }}
              className="hidden sm:flex items-center gap-1.5 bg-purple-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm hover:bg-purple-700 transition-colors"
            >
              <FileText size={15} />
              <span>Write Prescription</span>
            </button>
            <button
              onClick={openAddModal}
              className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-emerald-700 transition-colors"
            >
              <Plus size={16} />
              <span>Register Patient</span>
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6 mt-2">
        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Registered Patients</p>
              <h3 className="text-2xl font-black text-foreground mt-1">{patients.length}</h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Users size={22} />
            </div>
          </div>

          <div className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Drug Allergy Alerts</p>
              <h3 className="text-2xl font-black text-rose-500 mt-1">
                {patients.filter(p => p.allergies && p.allergies.trim().length > 0).length}
              </h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
              <AlertTriangle size={22} />
            </div>
          </div>

          <div
            onClick={() => navigate('/pharmacy/prescriptions')}
            className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between cursor-pointer hover:border-purple-500/40 transition-colors"
          >
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Pending Rx Queue</p>
              <h3 className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">{totalPendingRxCount}</h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <FileText size={22} />
            </div>
          </div>

          <div className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Patient Credit (Deyn)</p>
              <h3 className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {formatCurrency(totalCreditOutstanding)}
              </h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <CreditCard size={22} />
            </div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative max-w-md w-full">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient name, code, phone, diagnosis, or allergy..."
              className="w-full pl-10 pr-4 h-11 rounded-xl bg-card border border-input text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto">
            {([
              { id: 'all', label: 'All Patients' },
              { id: 'pending_rx', label: 'Pending Rx' },
              { id: 'allergies', label: 'Allergy Alerts' },
              { id: 'credit', label: 'With Credit (Deyn)' },
            ] as const).map(f => (
              <button
                key={f.id}
                onClick={() => setFilterMode(f.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
                  filterMode === f.id
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-card border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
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

        {/* Patients Table */}
        <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Patient</th>
                  <th className="py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Contact</th>
                  <th className="py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Primary Diagnosis & Doctor</th>
                  <th className="py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">Allergies</th>
                  <th className="py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider">History & Credit</th>
                  <th className="py-3.5 px-4 text-xs font-bold text-muted-foreground uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading && patients.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-muted-foreground text-sm">
                      Loading pharmacy patient records...
                    </td>
                  </tr>
                ) : filteredPatients.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-14 text-center text-muted-foreground">
                      <Users size={34} className="mx-auto mb-2 opacity-35" />
                      <p className="font-bold text-sm text-foreground">No pharmacy patients found</p>
                      <p className="text-xs mt-1">Register a patient to track diagnoses, prescriptions, and dispensary balances.</p>
                      <button
                        onClick={openAddModal}
                        className="mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors inline-flex items-center gap-1.5"
                      >
                        <Plus size={14} />
                        <span>Register Patient</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((patient) => {
                    const rxList = getPatientRxList(patient);
                    const pendingRx = rxList.filter(r => r.status === 'pending');
                    const debtBal = getPatientDebtBalance(patient);

                    return (
                      <tr
                        key={patient.id}
                        onClick={() => openPatientDrawer(patient)}
                        className="hover:bg-muted/20 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-black text-xs shrink-0">
                              {(patient.full_name || 'P').slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-bold text-sm text-foreground">{patient.full_name}</p>
                              <p className="text-[11px] text-muted-foreground font-mono">
                                {patient.patient_code || 'PT'} • {patient.gender || 'N/A'}
                                {patient.age != null ? ` • ${patient.age} yrs` : ''}
                                {patient.blood_group ? ` • ${patient.blood_group}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-xs">
                          <div className="space-y-0.5">
                            <p className="font-medium text-foreground flex items-center gap-1.5">
                              <Phone size={12} className="text-muted-foreground" />
                              <span>{patient.phone || '—'}</span>
                            </p>
                            {patient.address && (
                              <p className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
                                <MapPin size={11} />
                                <span className="truncate max-w-[160px]">{patient.address}</span>
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-xs">
                          {patient.primary_diagnosis ? (
                            <span className="inline-block px-2 py-0.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 font-semibold">
                              {patient.primary_diagnosis}
                            </span>
                          ) : (
                            <span className="text-muted-foreground italic">No diagnosis recorded</span>
                          )}
                          {patient.assigned_doctor_name && (
                            <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                              <Stethoscope size={11} />
                              <span>Dr. {patient.assigned_doctor_name}</span>
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-xs">
                          {patient.allergies && patient.allergies.trim().length > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold border border-rose-500/20">
                              <AlertTriangle size={11} />
                              <span className="truncate max-w-[140px]">{patient.allergies}</span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground">None reported</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-xs">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-foreground">{rxList.length} Rx</span>
                              {pendingRx.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400">
                                  {pendingRx.length} Pending
                                </span>
                              )}
                            </div>
                            {debtBal > 0 && (
                              <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                Deyn: {formatCurrency(debtBal)}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openPrescriptionForPatient(patient)}
                              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400 hover:bg-purple-500/25 transition-colors inline-flex items-center gap-1"
                              title="Write Prescription"
                            >
                              <FileText size={13} />
                              <span>+ Rx</span>
                            </button>
                            {pendingRx.length > 0 && (
                              <button
                                onClick={() => navigate(`/pharmacy/pos?rxId=${pendingRx[0].id}`)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors inline-flex items-center gap-1"
                                title="Dispense Pending Prescription"
                              >
                                <ShoppingCart size={13} />
                                <span>POS</span>
                              </button>
                            )}
                            <button
                              onClick={() => openEditModal(patient)}
                              className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                              title="Edit Patient"
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              onClick={() => handleDelete(patient)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500"
                              title="Delete Patient"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Patient History & Diagnosis Detail Modal */}
      {selectedPatient && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-4xl w-full p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-black text-base">
                  {(selectedPatient.full_name || 'P').slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-xl text-foreground">{selectedPatient.full_name}</h3>
                    {selectedPatient.patient_code && (
                      <span className="font-mono text-xs px-2 py-0.5 rounded-lg bg-muted text-muted-foreground font-bold">
                        {selectedPatient.patient_code}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {selectedPatient.gender || 'N/A'}
                    {selectedPatient.age != null ? ` • ${selectedPatient.age} yrs` : ''}
                    {selectedPatient.blood_group ? ` • Blood: ${selectedPatient.blood_group}` : ''}
                    {selectedPatient.phone ? ` • ${selectedPatient.phone}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => openPrescriptionForPatient(selectedPatient)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-purple-600 text-white hover:bg-purple-700 transition-colors inline-flex items-center gap-1.5 shadow-sm"
                >
                  <FileText size={14} />
                  <span>New Prescription</span>
                </button>
                <button
                  onClick={() => {
                    const pending = getPatientRxList(selectedPatient).find(r => r.status === 'pending');
                    navigate(pending ? `/pharmacy/pos?rxId=${pending.id}` : '/pharmacy/pos');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors inline-flex items-center gap-1.5 shadow-sm"
                >
                  <ShoppingCart size={14} />
                  <span>Open Dispensary POS</span>
                </button>
                <button
                  onClick={() => setSelectedPatient(null)}
                  className="p-2 rounded-xl hover:bg-muted text-muted-foreground"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Allergies Warning */}
            {selectedPatient.allergies && selectedPatient.allergies.trim().length > 0 && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2.5 text-xs text-rose-600 dark:text-rose-400 font-bold">
                <AlertTriangle size={18} className="shrink-0" />
                <div>
                  <span className="uppercase tracking-wider text-[10px] block">Critical Drug Allergy Alert</span>
                  <span className="text-sm">{selectedPatient.allergies}</span>
                </div>
              </div>
            )}

            {/* Assign / Update Clinical Diagnosis Box */}
            <form
              onSubmit={handleSaveInlineDiagnosis}
              className="p-4 rounded-2xl bg-muted/20 border border-border space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Activity size={14} className="text-primary" />
                  <span>Assigned Diagnosis & Attending Physician</span>
                </h4>
                {getPatientDebtBalance(selectedPatient) > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate('/credit-record')}
                    className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                  >
                    <CreditCard size={13} />
                    <span>Outstanding Deyn: {formatCurrency(getPatientDebtBalance(selectedPatient))} (Settle)</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={diagDraft}
                  onChange={(e) => setDiagDraft(e.target.value)}
                  placeholder="Enter patient clinical diagnosis / chronic condition..."
                  className="sm:col-span-6 px-3.5 h-10 rounded-xl border border-input bg-card text-xs font-semibold text-foreground focus:outline-none focus:border-primary"
                />
                <select
                  value={diagDoctorId}
                  onChange={(e) => setDiagDoctorId(e.target.value)}
                  className="sm:col-span-4 px-3 h-10 rounded-xl border border-input bg-card text-xs text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="">-- Attending Doctor --</option>
                  {doctors.filter(d => d.is_active !== false).map(d => (
                    <option key={d.id} value={d.id}>Dr. {d.name}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={savingDiag}
                  className="sm:col-span-2 h-10 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {savingDiag ? 'Saving...' : 'Save Diagnosis'}
                </button>
              </div>

              {(selectedPatient.medical_history || selectedPatient.notes) && (
                <div className="text-xs text-muted-foreground pt-1 flex flex-wrap gap-4">
                  {selectedPatient.medical_history && (
                    <span><strong className="text-foreground">Medical History:</strong> {selectedPatient.medical_history}</span>
                  )}
                  {selectedPatient.notes && (
                    <span><strong className="text-foreground">Notes:</strong> {selectedPatient.notes}</span>
                  )}
                </div>
              )}
            </form>

            {/* History Tabs */}
            <div className="flex gap-2 border-b border-border pb-2">
              <button
                onClick={() => setHistoryTab('rx')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                  historyTab === 'rx' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                Prescriptions & Diagnoses ({getPatientRxList(selectedPatient).length})
              </button>
              <button
                onClick={() => setHistoryTab('sales')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                  historyTab === 'sales' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                Dispensing Invoices & Credit ({getPatientSalesList(selectedPatient).length})
              </button>
            </div>

            {/* Tab 1: Prescriptions */}
            {historyTab === 'rx' && (
              <div className="space-y-3">
                {getPatientRxList(selectedPatient).length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-border text-center text-muted-foreground text-xs">
                    <FileText size={26} className="mx-auto mb-2 opacity-40" />
                    <p className="font-bold text-foreground text-sm">No prescriptions yet</p>
                    <p className="mt-1">Create a prescription above to send medications directly to the Prescriptions Queue.</p>
                  </div>
                ) : (
                  getPatientRxList(selectedPatient).map(rx => {
                    const rxItems = prescriptionItems.filter(i => i.prescription_id === rx.id);
                    return (
                      <div key={rx.id} className="p-4 rounded-2xl border border-border bg-background/50 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-purple-600 dark:text-purple-400">
                              {rx.prescription_number}
                            </span>
                            {rx.status === 'dispensed' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                                <CheckCircle2 size={11} /> Dispensed
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400 inline-flex items-center gap-1">
                                <Clock size={11} /> Pending Dispense
                              </span>
                            )}
                            <span className="text-[11px] text-muted-foreground">
                              {rx.created_at ? new Date(rx.created_at).toLocaleDateString() : ''}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">
                              Dr. <strong className="text-foreground">{rx.doctor_name || 'Prescriber'}</strong>
                            </span>
                            {rx.status === 'pending' && (
                              <button
                                onClick={() => {
                                  setSelectedPatient(null);
                                  navigate(`/pharmacy/pos?rxId=${rx.id}`);
                                }}
                                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1 shadow-sm"
                              >
                                <ShoppingCart size={13} />
                                <span>Dispense & Settle</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {rx.diagnosis && (
                          <p className="text-xs">
                            <span className="text-muted-foreground font-semibold">Diagnosis:</span>{' '}
                            <span className="font-bold text-foreground">{rx.diagnosis}</span>
                          </p>
                        )}

                        {rxItems.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {rxItems.map((item, i) => (
                              <div key={item.id || i} className="p-2.5 rounded-xl bg-card border border-border text-xs flex justify-between gap-2">
                                <div>
                                  <p className="font-bold text-foreground">{item.medicine_name}</p>
                                  <p className="text-[11px] text-muted-foreground">
                                    {item.dosage} • {item.frequency} • {item.duration}
                                  </p>
                                </div>
                                <span className="font-bold text-foreground shrink-0">
                                  {item.quantity} {item.unit_name}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Tab 2: Dispensing Sales & Credit */}
            {historyTab === 'sales' && (
              <div className="space-y-3">
                {getPatientSalesList(selectedPatient).length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-border text-center text-muted-foreground text-xs">
                    <ShoppingCart size={26} className="mx-auto mb-2 opacity-40" />
                    <p className="font-bold text-foreground text-sm">No dispensary invoices yet</p>
                    <p className="mt-1">Completed Dispensary POS checkouts (cash or credit) appear here.</p>
                  </div>
                ) : (
                  getPatientSalesList(selectedPatient).map(sale => {
                    const items = pharmacySaleItems.filter(si => si.pharmacy_sale_id === sale.id);
                    return (
                      <div key={sale.id} className="p-4 rounded-2xl border border-border bg-background/50 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {sale.invoice_number}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              sale.payment_status === 'paid'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            }`}>
                              {sale.payment_status} ({sale.payment_method || 'cash'})
                            </span>
                            <span className="text-muted-foreground">
                              {sale.created_at ? new Date(sale.created_at).toLocaleString() : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-bold">
                            <span>Net: {formatCurrency(sale.net_amount)}</span>
                            <span className="text-emerald-600 dark:text-emerald-400">Paid: {formatCurrency(sale.paid_amount)}</span>
                            {Number(sale.balance_amount) > 0 && (
                              <span className="text-amber-600 dark:text-amber-400">Deyn: {formatCurrency(sale.balance_amount)}</span>
                            )}
                          </div>
                        </div>
                        {items.length > 0 && (
                          <div className="text-[11px] text-muted-foreground flex flex-wrap gap-2">
                            {items.map((it, idx) => (
                              <span key={it.id || idx} className="px-2 py-0.5 rounded-md bg-card border border-border">
                                {it.medicine_name} x{it.quantity} {it.unit_name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Register / Edit Patient Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-8 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <User size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-foreground">
                    {editingPatient ? 'Edit Pharmacy Patient' : 'Register New Pharmacy Patient'}
                  </h3>
                  <p className="text-xs text-muted-foreground">Manage patient profile, drug allergies, and primary diagnosis</p>
                </div>
              </div>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Full Name <span className="text-destructive">*</span></label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    placeholder="Patient full name"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm font-bold text-foreground"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Phone Number</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+252 61..."
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Gender</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full px-3 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Age</label>
                  <input
                    type="number"
                    min="0"
                    max="130"
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    placeholder="Age"
                    className="w-full px-3 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Blood Group</label>
                  <select
                    value={form.blood_group}
                    onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                    className="w-full px-3 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  >
                    <option value="">Unknown</option>
                    {BLOOD_GROUPS.map(bg => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Date of Birth</label>
                  <input
                    type="date"
                    value={form.date_of_birth}
                    onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                    className="w-full px-2.5 h-10 rounded-xl border border-input bg-background text-xs text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Assigned Diagnosis</label>
                  <input
                    type="text"
                    value={form.primary_diagnosis}
                    onChange={(e) => setForm({ ...form, primary_diagnosis: e.target.value })}
                    placeholder="e.g. Hypertension, Type 2 Diabetes, Acute Bronchitis"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Attending Doctor / Prescriber</label>
                  <select
                    value={form.assigned_doctor_id}
                    onChange={(e) => {
                      const docId = e.target.value;
                      const doc = doctors.find(d => d.id === docId);
                      setForm({
                        ...form,
                        assigned_doctor_id: docId,
                        assigned_doctor_name: doc?.name || '',
                      });
                    }}
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  >
                    <option value="">-- Unassigned --</option>
                    {doctors.filter(d => d.is_active !== false).map(d => (
                      <option key={d.id} value={d.id}>
                        Dr. {d.name} ({d.specialization})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-rose-600 dark:text-rose-400">Known Drug Allergies</label>
                  <input
                    type="text"
                    value={form.allergies}
                    onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                    placeholder="e.g. Penicillin, Sulfa drugs, Aspirin"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Address / Residence</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="District / Street"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Chronic Conditions / Medical History</label>
                  <textarea
                    rows={2}
                    value={form.medical_history}
                    onChange={(e) => setForm({ ...form, medical_history: e.target.value })}
                    placeholder="Previous hospitalizations, chronic illnesses, ongoing therapies..."
                    className="w-full p-3 rounded-xl border border-input bg-background text-xs text-foreground"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground">Pharmacy Clinical Notes</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Counseling preferences, caregiver info..."
                    className="w-full p-3 rounded-xl border border-input bg-background text-xs text-foreground"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold bg-muted text-foreground hover:bg-muted/80"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingPatient ? 'Save Changes' : 'Register Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clinical Prescription Modal */}
      {currentStore?.id && (
        <CreatePrescriptionModal
          open={showRxModal}
          onClose={() => setShowRxModal(false)}
          storeId={currentStore.id}
          patients={patients}
          doctors={doctors}
          medicines={medicines}
          units={units}
          initialPatientId={rxPatientId}
          initialDiagnosis={rxDiagnosis}
          onPatientCreated={(newPt) => setPatients(prev => [newPt, ...prev])}
          onSuccess={(rx, opts) => {
            setShowRxModal(false);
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

