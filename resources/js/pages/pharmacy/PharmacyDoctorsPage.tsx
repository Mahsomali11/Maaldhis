import { useState, useEffect, useCallback, useMemo } from 'react';
import { router } from '@inertiajs/react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import { cacheRecords } from '@/lib/offline/indexedDb';
import CreatePrescriptionModal from '@/components/pharmacy/CreatePrescriptionModal';
import type { Doctor, Patient } from '@/types';
import type { Prescription, PrescriptionItem, PharmacyMedicine, PharmacyUnit } from '@/lib/pharmacy';
import { toast } from 'sonner';
import { isValidEmail, normalizeEmail } from '@/lib/validation';
import { getCsrfToken } from '@/context/AppContext';
import {
  Stethoscope, Plus, Search, Phone, Mail, Clock, Edit2, Trash2,
  X, ShieldCheck, Lock, Eye, EyeOff, FileText, Users, CheckCircle2,
  ShoppingCart, RefreshCw, BadgeCheck
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const PHARMACY_SPECIALIZATIONS = [
  'General Physician',
  'Internal Medicine Specialist',
  'Pediatrician',
  'OB/GYN Specialist',
  'Clinical Pharmacist / Prescriber',
  'Family Medicine',
  'Cardiologist',
  'Dermatologist',
  'ENT Specialist',
  'Consulting Specialist',
];

const QUICK_SCHEDULES = [
  'Mon - Sat: 09:00 AM - 05:00 PM',
  'Mon - Fri: 08:30 AM - 04:30 PM',
  'Sat - Thu: 08:00 AM - 02:00 PM',
  'Evening Shift: 04:00 PM - 10:00 PM',
  'On-Call / Visiting Prescriber',
];

export default function PharmacyDoctorsPage() {
  const { currentStore } = useApp();
  const navigate = (url: string) => router.visit(url);

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [prescriptionItems, setPrescriptionItems] = useState<PrescriptionItem[]>([]);
  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [units, setUnits] = useState<PharmacyUnit[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [specializationFilter, setSpecializationFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Create / Edit Doctor Modal
  const [showModal, setShowModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Doctor | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [form, setForm] = useState({
    name: '',
    specialization: PHARMACY_SPECIALIZATIONS[0],
    custom_specialization: '',
    license_number: '',
    phone: '',
    email: '',
    working_hours: QUICK_SCHEDULES[0],
    password: 'Doctor@123',
    create_staff_login: true,
    is_active: true,
    notes: '',
  });

  // Prescription Pad & Doctor History Drawer
  const [showRxModal, setShowRxModal] = useState(false);
  const [rxDoctorId, setRxDoctorId] = useState('');
  const [historyDoctor, setHistoryDoctor] = useState<Doctor | null>(null);

  const loadData = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      let docList: Doctor[] = [];
      try {
        const res = await fetch(`/api/pharmacy/doctors?store_id=${currentStore.id}`, {
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            docList = data;
            if (data.length > 0) cacheRecords('doctors', data).catch(() => {});
          }
        }
      } catch {
        // Fallback below
      }

      if (docList.length === 0) {
        const { data } = await api
          .from('doctors')
          .select('*')
          .eq('store_id', currentStore.id)
          .order('name', { ascending: true });
        if (data) docList = data as Doctor[];
      }

      setDoctors(docList);

      const [ptRes, rxRes, rxItemRes, medRes, unitRes] = await Promise.all([
        api.from('patients').select('*').eq('store_id', currentStore.id).order('full_name', { ascending: true }),
        api.from('prescriptions').select('*').eq('store_id', currentStore.id).order('created_at', { ascending: false }),
        api.from('prescription_items').select('*'),
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_units').select('*').eq('store_id', currentStore.id),
      ]);

      if (ptRes.data) setPatients(ptRes.data as Patient[]);
      if (rxRes.data) setPrescriptions(rxRes.data as Prescription[]);
      if (rxItemRes.data) setPrescriptionItems(rxItemRes.data as PrescriptionItem[]);
      if (medRes.data) setMedicines(medRes.data as PharmacyMedicine[]);
      if (unitRes.data) setUnits(unitRes.data as PharmacyUnit[]);
    } catch (err) {
      console.error('[PharmacyDoctorsPage] Failed to load data:', err);
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getDoctorRxList = useCallback(
    (doc: Doctor) => {
      const dName = (doc.name || '').trim().toLowerCase();
      return prescriptions.filter(
        rx => rx.doctor_id === doc.id || (dName && (rx.doctor_name || '').trim().toLowerCase() === dName)
      );
    },
    [prescriptions]
  );

  const openNewDoctorModal = () => {
    setEditingDoctor(null);
    setForm({
      name: '',
      specialization: PHARMACY_SPECIALIZATIONS[0],
      custom_specialization: '',
      license_number: '',
      phone: '',
      email: '',
      working_hours: QUICK_SCHEDULES[0],
      password: 'Doctor@123',
      create_staff_login: true,
      is_active: true,
      notes: '',
    });
    setShowPassword(false);
    setShowModal(true);
  };

  const openEditDoctorModal = (doc: Doctor) => {
    setEditingDoctor(doc);
    const isStandard = PHARMACY_SPECIALIZATIONS.includes(doc.specialization);
    setForm({
      name: doc.name,
      specialization: isStandard ? doc.specialization : 'Other',
      custom_specialization: isStandard ? '' : doc.specialization,
      license_number: doc.license_number || '',
      phone: doc.phone || '',
      email: doc.email || '',
      working_hours: doc.working_hours || QUICK_SCHEDULES[0],
      password: '',
      create_staff_login: Boolean(doc.staff_account_id || doc.user_id),
      is_active: doc.is_active !== false,
      notes: doc.notes || '',
    });
    setShowPassword(false);
    setShowModal(true);
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id) return;

    if (!form.name.trim()) {
      toast.error('Doctor full name is required');
      return;
    }
    const normalizedEmail = normalizeEmail(form.email);
    if (!editingDoctor && form.create_staff_login && !normalizedEmail) {
      toast.error('Email is required when creating a Resident Doctor login account');
      return;
    }
    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      toast.error('Please enter a valid email address (e.g. name@example.com).');
      return;
    }

    const finalSpecialization =
      form.specialization === 'Other'
        ? form.custom_specialization.trim() || 'General Physician'
        : form.specialization;

    setSaving(true);
    try {
      if (editingDoctor) {
        const payload: any = {
          name: form.name.trim(),
          specialization: finalSpecialization,
          license_number: form.license_number.trim() || null,
          phone: form.phone.trim(),
          email: form.email.trim() ? form.email.trim().toLowerCase() : null,
          working_hours: form.working_hours.trim(),
          is_active: form.is_active,
          notes: form.notes.trim() || null,
        };
        if (form.password.trim()) {
          payload.password = form.password.trim();
        }

        let updatedViaApi = false;
        try {
          const csrf = getCsrfToken();
          const res = await fetch(`/api/pharmacy/doctors/${editingDoctor.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
            },
            credentials: 'same-origin',
            body: JSON.stringify(payload),
          });
          if (res.ok) updatedViaApi = true;
          else {
            const errJson = await res.json().catch(() => ({}));
            const firstErr = errJson?.errors && typeof errJson.errors === 'object'
              ? Object.values(errJson.errors).flat().find(Boolean)
              : null;
            if (firstErr || errJson?.message) throw new Error(String(firstErr || errJson.message));
          }
        } catch (netErr: any) {
          if (netErr?.message && !String(netErr.message).includes('Failed to fetch')) {
            throw netErr;
          }
        }

        if (!updatedViaApi) {
          const { error: apiErr } = await api.from('doctors').update(payload).eq('id', editingDoctor.id);
          if (apiErr) throw new Error(apiErr.message || 'Failed to update doctor');
        }

        toast.success('Doctor profile updated');
      } else {
        const payload: any = {
          store_id: currentStore.id,
          name: form.name.trim(),
          specialization: finalSpecialization,
          license_number: form.license_number.trim() || null,
          phone: form.phone.trim(),
          email: form.email.trim() ? form.email.trim().toLowerCase() : null,
          working_hours: form.working_hours.trim(),
          create_staff_login: form.create_staff_login,
          password: form.create_staff_login ? (form.password.trim() || 'Doctor@123') : undefined,
          notes: form.notes.trim() || null,
          is_active: true,
        };

        let createdViaApi = false;
        try {
          const csrf = getCsrfToken();
          const res = await fetch('/api/pharmacy/doctors', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
            },
            credentials: 'same-origin',
            body: JSON.stringify(payload),
          });
          if (res.ok) {
            createdViaApi = true;
          } else {
            const errJson = await res.json().catch(() => ({}));
            const firstErr = errJson?.errors && typeof errJson.errors === 'object'
              ? Object.values(errJson.errors).flat().find(Boolean)
              : null;
            if (firstErr || errJson?.message || errJson?.error) throw new Error(String(firstErr || errJson.message || errJson.error));
          }
        } catch (netErr: any) {
          if (netErr?.message && !String(netErr.message).includes('Failed to fetch')) {
            throw netErr;
          }
        }

        if (!createdViaApi) {
          const { error: apiErr } = await api.from('doctors').insert(payload);
          if (apiErr) throw new Error(apiErr.message || 'Failed to register doctor');
        }

        toast.success(
          form.create_staff_login
            ? 'Resident Doctor created & synced with Staff Accounts!'
            : 'Prescriber added to Pharmacy directory!'
        );
      }

      setShowModal(false);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Operation failed');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      let handledViaApi = false;
      try {
        const res = await fetch(`/api/pharmacy/doctors/${deleteTarget.id}`, {
          method: 'DELETE',
          headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'same-origin',
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          toast.success(data?.message || 'Doctor removed');
          handledViaApi = true;
        }
      } catch {
        // Fallback below
      }

      if (!handledViaApi) {
        const { error } = await api.from('doctors').delete().eq('id', deleteTarget.id);
        if (error) throw error;
        toast.success('Doctor removed');
      }

      setDeleteTarget(null);
      if (historyDoctor?.id === deleteTarget.id) setHistoryDoctor(null);
      loadData();
    } catch (err: any) {
      toast.error('Failed to remove doctor: ' + (err?.message || 'Error'));
    }
  };

  const filteredDoctors = useMemo(() => {
    const q = search.toLowerCase().trim();
    return doctors.filter(doc => {
      const matchesQ =
        !q ||
        doc.name?.toLowerCase().includes(q) ||
        doc.specialization?.toLowerCase().includes(q) ||
        doc.phone?.toLowerCase().includes(q) ||
        doc.email?.toLowerCase().includes(q) ||
        doc.license_number?.toLowerCase().includes(q);

      if (!matchesQ) return false;
      if (specializationFilter !== 'all' && doc.specialization !== specializationFilter) return false;
      if (statusFilter === 'active' && doc.is_active === false) return false;
      if (statusFilter === 'inactive' && doc.is_active !== false) return false;
      return true;
    });
  }, [doctors, search, specializationFilter, statusFilter]);

  const residentDoctorsCount = doctors.filter(d => d.is_active !== false && Boolean(d.staff_account_id)).length;
  const totalPrescriptionsCount = prescriptions.length;
  const pendingRxCount = prescriptions.filter(r => r.status === 'pending').length;

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Pharmacy Doctors & Prescribers"
        rightAction={
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/pharmacy/patients')}
              className="hidden sm:flex items-center gap-1.5 bg-muted text-foreground border border-border px-4 py-2 rounded-xl text-xs font-bold shadow-sm hover:bg-muted/80 transition-colors"
            >
              <Users size={15} />
              <span>Patients Directory</span>
            </button>
            <button
              onClick={openNewDoctorModal}
              className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-emerald-700 transition-colors"
            >
              <Plus size={16} />
              <span>Add Doctor / Prescriber</span>
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6 mt-2">
        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Doctors & Prescribers</p>
              <h3 className="text-2xl font-black text-foreground mt-1">{doctors.length}</h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Stethoscope size={22} />
            </div>
          </div>

          <div className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Resident Logins Active</p>
              <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{residentDoctorsCount}</h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck size={22} />
            </div>
          </div>

          <div className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Rx Issued</p>
              <h3 className="text-2xl font-black text-foreground mt-1">{totalPrescriptionsCount}</h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <FileText size={22} />
            </div>
          </div>

          <div
            onClick={() => navigate('/pharmacy/prescriptions')}
            className="bg-card rounded-2xl border border-border p-5 shadow-sm flex items-center justify-between cursor-pointer hover:border-purple-500/40 transition-colors"
          >
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Pending Rx Queue</p>
              <h3 className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">{pendingRxCount}</h3>
            </div>
            <div className="w-11 h-11 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Clock size={22} />
            </div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative max-w-md w-full">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search doctor name, specialty, license #, phone, or email..."
              className="w-full pl-10 pr-4 h-11 rounded-xl bg-card border border-input text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={specializationFilter}
              onChange={(e) => setSpecializationFilter(e.target.value)}
              className="px-3 h-10 rounded-xl border border-input bg-card text-xs font-semibold text-foreground"
            >
              <option value="all">All Specializations</option>
              {PHARMACY_SPECIALIZATIONS.map(spec => (
                <option key={spec} value={spec}>{spec}</option>
              ))}
            </select>

            {(['all', 'active', 'inactive'] as const).map(st => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-all ${
                  statusFilter === st
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-card border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {st}
              </button>
            ))}

            <button
              onClick={loadData}
              className="p-2.5 h-9 w-9 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground flex items-center justify-center shadow-sm"
              title="Refresh"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Doctors Grid */}
        {loading && doctors.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-12 text-center text-muted-foreground text-sm">
            Loading pharmacy prescribers...
          </div>
        ) : filteredDoctors.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-14 text-center text-muted-foreground">
            <Stethoscope size={36} className="mx-auto mb-3 opacity-35" />
            <p className="font-bold text-sm text-foreground">No doctors or prescribers registered yet</p>
            <p className="text-xs mt-1 max-w-md mx-auto">
              Add resident doctors or referring physicians to issue clinical diagnoses and route prescriptions straight to the Dispensary Queue.
            </p>
            <button
              onClick={openNewDoctorModal}
              className="mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>Add First Doctor</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredDoctors.map(doc => {
              const docRx = getDoctorRxList(doc);
              const pendingForDoc = docRx.filter(r => r.status === 'pending').length;
              const isInactive = doc.is_active === false;

              return (
                <div
                  key={doc.id}
                  className={`bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4 transition-all ${
                    isInactive ? 'opacity-65' : 'hover:border-primary/40'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Stethoscope size={20} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-bold text-sm text-foreground truncate">Dr. {doc.name}</h3>
                          <p className="text-xs text-primary font-semibold truncate">{doc.specialization}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEditDoctorModal(doc)}
                          className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                          title="Edit Doctor"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(doc)}
                          className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500"
                          title="Delete / Deactivate"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {doc.staff_account_id ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                          <BadgeCheck size={11} /> Resident Staff Login
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground">
                          Visiting / External Prescriber
                        </span>
                      )}
                      {isInactive && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-500">
                          Inactive
                        </span>
                      )}
                      {doc.license_number && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          Lic: {doc.license_number}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs text-muted-foreground pt-1">
                      {doc.phone && (
                        <p className="flex items-center gap-2">
                          <Phone size={13} className="shrink-0" />
                          <span className="text-foreground font-medium">{doc.phone}</span>
                        </p>
                      )}
                      {doc.email && (
                        <p className="flex items-center gap-2 truncate">
                          <Mail size={13} className="shrink-0" />
                          <span className="truncate">{doc.email}</span>
                        </p>
                      )}
                      {doc.working_hours && (
                        <p className="flex items-center gap-2">
                          <Clock size={13} className="shrink-0" />
                          <span className="truncate">{doc.working_hours}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Prescriptions Issued: <strong className="text-foreground">{docRx.length}</strong></span>
                      {pendingForDoc > 0 && (
                        <span className="font-bold text-purple-600 dark:text-purple-400">
                          {pendingForDoc} Pending Rx
                        </span>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          setRxDoctorId(doc.id);
                          setShowRxModal(true);
                        }}
                        disabled={isInactive}
                        className="flex-1 py-2 rounded-xl text-xs font-bold bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <FileText size={13} />
                        <span>Write Prescription</span>
                      </button>
                      <button
                        onClick={() => setHistoryDoctor(doc)}
                        className="px-3 py-2 rounded-xl text-xs font-bold bg-muted text-foreground hover:bg-muted/80 transition-colors"
                      >
                        History
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Doctor Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-5 my-8 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Stethoscope size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-foreground">
                    {editingDoctor ? 'Edit Doctor / Prescriber' : 'Add Doctor / Prescriber'}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Configure clinical prescriber profile & optional Resident Doctor portal credentials
                  </p>
                </div>
              </div>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveDoctor} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Full Name <span className="text-destructive">*</span></label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Mohamed Ali"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm font-bold text-foreground"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Medical License # (Optional)</label>
                  <input
                    type="text"
                    value={form.license_number}
                    onChange={(e) => setForm({ ...form, license_number: e.target.value })}
                    placeholder="e.g. MD-20491"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Specialization</label>
                  <select
                    value={form.specialization}
                    onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  >
                    {PHARMACY_SPECIALIZATIONS.map(spec => (
                      <option key={spec} value={spec}>{spec}</option>
                    ))}
                    <option value="Other">Other Specialty</option>
                  </select>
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

              {form.specialization === 'Other' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">Custom Specialization</label>
                  <input
                    type="text"
                    value={form.custom_specialization}
                    onChange={(e) => setForm({ ...form, custom_specialization: e.target.value })}
                    placeholder="Specify clinical specialty"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground">Consultation Hours</label>
                <input
                  type="text"
                  value={form.working_hours}
                  onChange={(e) => setForm({ ...form, working_hours: e.target.value })}
                  className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                />
                <div className="flex flex-wrap gap-1">
                  {QUICK_SCHEDULES.slice(0, 3).map(sch => (
                    <button
                      key={sch}
                      type="button"
                      onClick={() => setForm({ ...form, working_hours: sch })}
                      className="text-[10px] px-2 py-0.5 rounded bg-muted hover:bg-muted/80 text-muted-foreground"
                    >
                      {sch}
                    </button>
                  ))}
                </div>
              </div>

              {!editingDoctor && (
                <div className="p-3.5 rounded-2xl bg-muted/20 border border-border flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-foreground">Create Resident Doctor Staff Login</p>
                    <p className="text-[11px] text-muted-foreground">
                      Allow this doctor to sign in to manage patients, diagnoses, and prescriptions
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.create_staff_login}
                    onChange={(e) => setForm({ ...form, create_staff_login: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">
                    Email {(!editingDoctor && form.create_staff_login) ? <span className="text-destructive">*</span> : '(Optional)'}
                  </label>
                  <input
                    type="email"
                    required={!editingDoctor && form.create_staff_login}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="doctor@pharmacy.com"
                    className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                  />
                </div>

                {(form.create_staff_login || Boolean(editingDoctor?.user_id)) && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-foreground flex items-center gap-1">
                      <Lock size={12} />
                      <span>{editingDoctor ? 'Reset Password (Optional)' : 'Portal Login Password'}</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        placeholder={editingDoctor ? 'Leave blank to keep unchanged' : 'Doctor@123'}
                        className="w-full pl-3.5 pr-9 h-10 rounded-xl border border-input bg-background text-sm text-foreground"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(prev => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {editingDoctor && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    id="doc_is_active"
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <label htmlFor="doc_is_active" className="text-xs font-bold text-foreground">
                    Doctor is currently active for consultations & prescriptions
                  </label>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground">Clinical Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Schedule preferences, consultation room, affiliated clinic..."
                  className="w-full p-3 rounded-xl border border-input bg-background text-xs text-foreground"
                />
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
                  {saving ? 'Saving...' : editingDoctor ? 'Update Doctor' : 'Save Doctor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Doctor Prescription History Modal */}
      {historyDoctor && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-card border border-border rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-5 my-8 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Stethoscope size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-foreground">Dr. {historyDoctor.name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {historyDoctor.specialization} {historyDoctor.license_number ? `• Lic #${historyDoctor.license_number}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const id = historyDoctor.id;
                    setHistoryDoctor(null);
                    setRxDoctorId(id);
                    setShowRxModal(true);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-purple-600 text-white hover:bg-purple-700 inline-flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  <span>Write Rx</span>
                </button>
                <button onClick={() => setHistoryDoctor(null)} className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground">
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {getDoctorRxList(historyDoctor).length === 0 ? (
                <div className="p-10 rounded-2xl border border-dashed border-border text-center text-muted-foreground text-xs">
                  <FileText size={28} className="mx-auto mb-2 opacity-40" />
                  <p className="font-bold text-foreground text-sm">No prescriptions issued yet</p>
                  <p className="mt-1">Prescriptions written by Dr. {historyDoctor.name} will sync here and in the Prescriptions Queue.</p>
                </div>
              ) : (
                getDoctorRxList(historyDoctor).map(rx => {
                  const items = prescriptionItems.filter(i => i.prescription_id === rx.id);
                  return (
                    <div key={rx.id} className="p-4 rounded-2xl border border-border bg-background/50 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-purple-600 dark:text-purple-400">{rx.prescription_number}</span>
                          {rx.status === 'dispensed' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle2 size={11} /> Dispensed
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400 inline-flex items-center gap-1">
                              <Clock size={11} /> Pending Dispense
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">
                            Patient: <strong className="text-foreground">{rx.patient_name}</strong>
                          </span>
                          {rx.status === 'pending' && (
                            <button
                              onClick={() => navigate(`/pharmacy/pos?rxId=${rx.id}`)}
                              className="px-3 py-1 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1"
                            >
                              <ShoppingCart size={12} />
                              <span>Dispense in POS</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {rx.diagnosis && (
                        <p className="text-xs">
                          <span className="text-muted-foreground">Diagnosis:</span> <strong className="text-foreground">{rx.diagnosis}</strong>
                        </p>
                      )}
                      {items.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {items.map((it, idx) => (
                            <span key={it.id || idx} className="px-2.5 py-1 rounded-lg bg-card border border-border text-[11px] font-medium">
                              {it.medicine_name} • {it.quantity} {it.unit_name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Write Prescription Modal */}
      {currentStore?.id && (
        <CreatePrescriptionModal
          open={showRxModal}
          onClose={() => setShowRxModal(false)}
          storeId={currentStore.id}
          patients={patients}
          doctors={doctors}
          medicines={medicines}
          units={units}
          initialDoctorId={rxDoctorId}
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

      {/* Delete / Deactivate Confirmation */}
      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Dr. {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              If this doctor already has prescriptions or consultation history, their account will be safely deactivated instead of deleted to preserve historical records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete} className="bg-destructive text-destructive-foreground">
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

