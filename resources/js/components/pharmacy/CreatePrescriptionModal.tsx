import { useState, useEffect, useMemo } from 'react';
import { api } from '@/api';
import type { Patient, Doctor } from '@/types';
import type { PharmacyMedicine, PharmacyUnit, Prescription } from '@/lib/pharmacy';
import { checkAllergyConflicts, checkDrugInteractions } from '@/lib/pharmacy-safety';
import { toast } from 'sonner';
import {
  FileText, Plus, Trash2, X, AlertTriangle, UserPlus, ShoppingCart, CheckCircle2, ShieldAlert
} from 'lucide-react';

interface RxDraftItem {
  medicine_id?: string;
  medicine_name: string;
  generic_name?: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  unit_name: string;
  instructions: string;
}

interface CreatePrescriptionModalProps {
  open: boolean;
  onClose: () => void;
  storeId: string;
  patients: Patient[];
  doctors: Doctor[];
  medicines: PharmacyMedicine[];
  units: PharmacyUnit[];
  initialPatientId?: string;
  initialDoctorId?: string;
  initialDiagnosis?: string;
  onPatientCreated?: (newPatient: Patient) => void;
  onSuccess: (rx: Prescription, options?: { openPos?: boolean }) => void;
}

const COMMON_DIAGNOSES = [
  'Upper Respiratory Tract Infection',
  'Acute Bacterial Pharyngitis',
  'Hypertension',
  'Type 2 Diabetes Mellitus',
  'Acute Gastritis',
  'Urinary Tract Infection',
  'Malaria / Acute Febrile Illness',
];

export default function CreatePrescriptionModal({
  open,
  onClose,
  storeId,
  patients,
  doctors,
  medicines,
  units,
  initialPatientId = '',
  initialDoctorId = '',
  initialDiagnosis = '',
  onPatientCreated,
  onSuccess,
}: CreatePrescriptionModalProps) {
  const [selectedPatientId, setSelectedPatientId] = useState(initialPatientId);
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [selectedDoctorId, setSelectedDoctorId] = useState(initialDoctorId);
  const [doctorName, setDoctorName] = useState('');
  const [diagnosis, setDiagnosis] = useState(initialDiagnosis);
  const [rxNotes, setRxNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [safetyConfirmed, setSafetyConfirmed] = useState(false);

  // Quick Register Patient inline
  const [showQuickPatient, setShowQuickPatient] = useState(false);
  const [qpName, setQpName] = useState('');
  const [qpPhone, setQpPhone] = useState('');
  const [qpAge, setQpAge] = useState('');
  const [qpGender, setQpGender] = useState('Male');
  const [qpAllergies, setQpAllergies] = useState('');
  const [savingPatient, setSavingPatient] = useState(false);

  const [formItems, setFormItems] = useState<RxDraftItem[]>([]);

  const selectedPatient = useMemo(
    () => patients.find(p => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const allergyWarnings = useMemo(
    () => checkAllergyConflicts(formItems, selectedPatient?.allergies),
    [formItems, selectedPatient?.allergies]
  );

  const interactionWarnings = useMemo(
    () => checkDrugInteractions(formItems),
    [formItems]
  );

  const hasSafetyWarnings = allergyWarnings.length > 0 || interactionWarnings.length > 0;

  useEffect(() => {
    setSafetyConfirmed(false);
  }, [formItems, selectedPatientId, open]);

  const makeDefaultItem = (): RxDraftItem => {
    const firstMed = medicines[0];
    const medUnits = firstMed ? units.filter(u => u.medicine_id === firstMed.id) : [];
    const defaultUnit = medUnits.find(u => u.is_default_selling) || medUnits[0];
    return {
      medicine_id: firstMed?.id,
      medicine_name: firstMed?.brand_name || '',
      generic_name: firstMed?.generic_name || '',
      dosage: firstMed ? `1 ${firstMed.dosage_form || 'Tablet'}` : '1 Tablet',
      frequency: 'TDS (3 times daily)',
      duration: '5 days',
      quantity: 15,
      unit_name: defaultUnit?.unit_name || firstMed?.dosage_form || 'Tablet',
      instructions: 'Take after meals',
    };
  };

  useEffect(() => {
    if (!open) return;

    const activeDoctors = doctors.filter(d => d.is_active !== false);
    const matchedDoc =
      (initialDoctorId ? doctors.find(d => d.id === initialDoctorId) : undefined) ||
      activeDoctors[0] ||
      doctors[0];

    setSelectedDoctorId(matchedDoc?.id || '');
    setDoctorName(matchedDoc?.name || '');

    const matchedPt = initialPatientId ? patients.find(p => p.id === initialPatientId) : undefined;
    if (matchedPt) {
      setSelectedPatientId(matchedPt.id);
      setPatientName(matchedPt.full_name || '');
      setPatientPhone(matchedPt.phone || '');
      setDiagnosis(initialDiagnosis || matchedPt.primary_diagnosis || '');
    } else {
      setSelectedPatientId('');
      setPatientName('');
      setPatientPhone('');
      setDiagnosis(initialDiagnosis || '');
    }

    setRxNotes('');
    setShowQuickPatient(false);
    setQpName('');
    setQpPhone('');
    setQpAge('');
    setQpGender('Male');
    setQpAllergies('');
    setFormItems([makeDefaultItem()]);
  }, [open, initialPatientId, initialDoctorId, initialDiagnosis]);

  if (!open) return null;

  const selectedPatientObj = selectedPatientId ? patients.find(p => p.id === selectedPatientId) : null;

  const handlePatientSelect = (pId: string) => {
    setSelectedPatientId(pId);
    if (!pId) {
      setPatientName('');
      setPatientPhone('');
      return;
    }
    const pt = patients.find(p => p.id === pId);
    if (pt) {
      setPatientName(pt.full_name || '');
      setPatientPhone(pt.phone || '');
      if (!diagnosis.trim() && pt.primary_diagnosis) {
        setDiagnosis(pt.primary_diagnosis);
      }
      if (!selectedDoctorId && pt.assigned_doctor_id) {
        const doc = doctors.find(d => d.id === pt.assigned_doctor_id);
        if (doc) {
          setSelectedDoctorId(doc.id);
          setDoctorName(doc.name);
        }
      }
    }
  };

  const handleDoctorSelect = (dId: string) => {
    setSelectedDoctorId(dId);
    if (!dId) return;
    const doc = doctors.find(d => d.id === dId);
    if (doc) {
      setDoctorName(doc.name);
    }
  };

  const handleQuickCreatePatient = async () => {
    if (!qpName.trim()) {
      toast.error('Patient full name is required');
      return;
    }
    setSavingPatient(true);
    try {
      const code = `PT-${String(patients.length + 1).padStart(4, '0')}`;
      const { data: createdPt, error } = await api
        .from('patients')
        .insert({
          store_id: storeId,
          patient_code: code,
          full_name: qpName.trim(),
          phone: qpPhone.trim() || null,
          age: qpAge ? parseInt(qpAge, 10) : null,
          gender: qpGender,
          allergies: qpAllergies.trim() || null,
          primary_diagnosis: diagnosis.trim() || null,
          assigned_doctor_id: selectedDoctorId || null,
          assigned_doctor_name: doctorName.trim() || null,
        } as any)
        .select()
        .single();

      if (error || !createdPt) {
        throw error || new Error('Failed to create patient');
      }

      // Mirror customer non-blockingly so credit/deyn works immediately in POS
      try {
        await api.from('customers').insert({
          store_id: storeId,
          customer_code: `C-${Math.floor(1000 + Math.random() * 9000)}`,
          name: qpName.trim(),
          phone: qpPhone.trim() || '',
        });
      } catch {
        // Non-blocking
      }

      onPatientCreated?.(createdPt as Patient);
      setSelectedPatientId(createdPt.id);
      setPatientName(createdPt.full_name || qpName.trim());
      setPatientPhone(createdPt.phone || qpPhone.trim());
      setShowQuickPatient(false);
      setQpName('');
      setQpPhone('');
      setQpAge('');
      setQpAllergies('');
      toast.success(`Patient "${createdPt.full_name}" registered & selected`);
    } catch (err: any) {
      toast.error('Failed to register patient: ' + (err?.message || 'Error'));
    } finally {
      setSavingPatient(false);
    }
  };

  const handleMedicineSelect = (index: number, medId: string) => {
    const med = medicines.find(m => m.id === medId);
    if (!med) return;
    const medUnits = units.filter(u => u.medicine_id === medId);
    const defaultUnit = medUnits.find(u => u.is_default_selling) || medUnits[0];

    setFormItems(prev => prev.map((item, i) => {
      if (i !== index) return item;
      return {
        ...item,
        medicine_id: med.id,
        medicine_name: med.brand_name,
        generic_name: med.generic_name,
        dosage: `1 ${med.dosage_form || 'Tablet'}`,
        unit_name: defaultUnit?.unit_name || med.dosage_form || 'Tablet',
      };
    }));
  };

  const handleAddLineItem = () => {
    setFormItems(prev => [
      ...prev,
      {
        medicine_name: '',
        dosage: '1 Tablet',
        frequency: 'BD (twice daily)',
        duration: '5 days',
        quantity: 10,
        unit_name: 'Tablet',
        instructions: 'Take after food',
      },
    ]);
  };

  const handleRemoveLineItem = (index: number) => {
    if (formItems.length <= 1) {
      toast.error('Prescription must have at least one medication item.');
      return;
    }
    setFormItems(prev => prev.filter((_, i) => i !== index));
  };

  const submitPrescription = async (openPos = false) => {
    if (!storeId) return;
    if (!patientName.trim()) {
      toast.error('Patient name is required.');
      return;
    }
    const validItems = formItems.filter(it => it.medicine_name.trim().length > 0);
    if (validItems.length === 0) {
      toast.error('Please add at least one medication.');
      return;
    }
    if (hasSafetyWarnings && !safetyConfirmed) {
      toast.error('Please review and confirm the Allergy / Drug Interaction warning before saving.');
      return;
    }

    setSaving(true);
    try {
      const rxNumber = `RX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const cleanDiagnosis = diagnosis.trim() || null;
      const cleanDoctorName = doctorName.trim() || null;

      const { data: rxData, error: rxErr } = await api
        .from('prescriptions')
        .insert({
          store_id: storeId,
          patient_id: selectedPatientId || null,
          patient_name: patientName.trim(),
          patient_phone: patientPhone.trim() || null,
          doctor_id: selectedDoctorId || null,
          doctor_name: cleanDoctorName,
          prescription_number: rxNumber,
          diagnosis: cleanDiagnosis,
          status: 'pending',
          notes: rxNotes.trim() || null,
        })
        .select()
        .single();

      if (rxErr || !rxData) throw rxErr || new Error('Failed to create prescription');

      const itemsPayload = validItems.map(item => ({
        prescription_id: rxData.id,
        medicine_id: item.medicine_id || null,
        medicine_name: item.medicine_name.trim(),
        generic_name: item.generic_name || null,
        dosage: item.dosage,
        frequency: item.frequency,
        duration: item.duration,
        quantity: item.quantity,
        unit_name: item.unit_name,
        instructions: item.instructions,
        is_dispensed: false,
      }));

      const { error: itemsErr } = await api.from('prescription_items').insert(itemsPayload);
      if (itemsErr) throw itemsErr;

      // Keep registered patient's primary diagnosis & attending doctor up to date
      if (selectedPatientId && cleanDiagnosis) {
        try {
          await api
            .from('patients')
            .update({
              primary_diagnosis: cleanDiagnosis,
              assigned_doctor_id: selectedDoctorId || null,
              assigned_doctor_name: cleanDoctorName,
            } as any)
            .eq('id', selectedPatientId);
        } catch {
          // Non-blocking metadata sync
        }
      }

      toast.success(`Prescription ${rxNumber} queued for dispensing!`);
      onSuccess(rxData as Prescription, { openPos });
    } catch (err: any) {
      toast.error('Failed to save prescription: ' + (err?.message || 'Error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-8 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <FileText size={20} />
            </div>
            <div>
              <h3 className="font-black text-lg text-foreground">Create Clinical Prescription</h3>
              <p className="text-xs text-muted-foreground">Flows directly into Prescriptions Queue & Dispensary POS</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitPrescription(false);
          }}
          className="space-y-4"
        >
          {/* Patient Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-foreground">Patient</label>
              <button
                type="button"
                onClick={() => setShowQuickPatient(prev => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
              >
                <UserPlus size={12} />
                <span>{showQuickPatient ? 'Close Quick Register' : 'Register New Patient'}</span>
              </button>
            </div>

            {showQuickPatient && (
              <div className="p-3.5 rounded-2xl bg-muted/30 border border-border space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Quick Patient Registration</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="Full Name *"
                    value={qpName}
                    onChange={(e) => setQpName(e.target.value)}
                    className="px-3 h-9 rounded-lg border border-input bg-card text-xs font-semibold text-foreground"
                  />
                  <input
                    type="text"
                    placeholder="Phone Number"
                    value={qpPhone}
                    onChange={(e) => setQpPhone(e.target.value)}
                    className="px-3 h-9 rounded-lg border border-input bg-card text-xs text-foreground"
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="0"
                      placeholder="Age"
                      value={qpAge}
                      onChange={(e) => setQpAge(e.target.value)}
                      className="w-20 px-3 h-9 rounded-lg border border-input bg-card text-xs text-foreground"
                    />
                    <select
                      value={qpGender}
                      onChange={(e) => setQpGender(e.target.value)}
                      className="flex-1 px-2.5 h-9 rounded-lg border border-input bg-card text-xs text-foreground"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    placeholder="Known Drug Allergies (if any)"
                    value={qpAllergies}
                    onChange={(e) => setQpAllergies(e.target.value)}
                    className="px-3 h-9 rounded-lg border border-input bg-card text-xs text-foreground"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingPatient}
                    onClick={handleQuickCreatePatient}
                    className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 disabled:opacity-50"
                  >
                    {savingPatient ? 'Registering...' : 'Save & Select Patient'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={selectedPatientId}
                onChange={(e) => handlePatientSelect(e.target.value)}
                className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none focus:border-primary"
              >
                <option value="">-- Walk-in Patient / Manual Entry --</option>
                {patients.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} {p.patient_code ? `(${p.patient_code})` : ''} {p.phone ? `• ${p.phone}` : ''}
                  </option>
                ))}
              </select>

              <input
                type="text"
                required
                placeholder="Patient Full Name *"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground font-bold shadow-sm focus:outline-none focus:border-primary"
              />
            </div>

            {selectedPatientObj?.allergies && selectedPatientObj.allergies.trim().length > 0 && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 font-bold">
                <AlertTriangle size={15} className="shrink-0" />
                <span>Allergy Alert: {selectedPatientObj.allergies}</span>
              </div>
            )}
          </div>

          {/* Prescribing Doctor & Diagnosis */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted-foreground">Prescribing Doctor / Clinician</label>
              <select
                value={selectedDoctorId}
                onChange={(e) => handleDoctorSelect(e.target.value)}
                className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none focus:border-primary"
              >
                <option value="">-- Custom / External Doctor --</option>
                {doctors.filter(d => d.is_active !== false).map(d => (
                  <option key={d.id} value={d.id}>
                    Dr. {d.name} ({d.specialization})
                  </option>
                ))}
              </select>
              {!selectedDoctorId && (
                <input
                  type="text"
                  placeholder="Enter Prescribing Doctor Name"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  className="w-full px-3.5 h-9 rounded-xl border border-input bg-background text-xs text-foreground mt-1.5"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted-foreground">Diagnosis / Clinical Indication</label>
              <input
                type="text"
                placeholder="e.g. Acute Bacterial Pharyngitis, Malaria, Hypertension"
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                className="w-full px-3.5 h-10 rounded-xl border border-input bg-background text-sm text-foreground shadow-sm focus:outline-none focus:border-primary"
              />
              <div className="flex flex-wrap gap-1 pt-0.5">
                {COMMON_DIAGNOSES.slice(0, 4).map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiagnosis(d)}
                    className="px-2 py-0.5 rounded-md bg-muted/60 hover:bg-muted text-[10px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Medications List */}
          <div className="p-4 rounded-2xl border border-border bg-muted/20 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-foreground">Medications & Regimen</h4>
              <button
                type="button"
                onClick={handleAddLineItem}
                className="px-3 py-1 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:opacity-90 flex items-center gap-1"
              >
                <Plus size={12} />
                <span>Add Medicine</span>
              </button>
            </div>

            <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
              {formItems.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-card border border-border space-y-3 shadow-sm text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">
                        Medicine (Catalog or Custom) <span className="text-destructive">*</span>
                      </label>
                      <div className="flex gap-2">
                        {medicines.length > 0 && (
                          <select
                            value={item.medicine_id || ''}
                            onChange={(e) => handleMedicineSelect(idx, e.target.value)}
                            className="w-1/2 px-2.5 h-9 rounded-lg border border-input bg-background text-xs font-semibold"
                          >
                            <option value="">-- Pick Drug --</option>
                            {medicines.map(m => (
                              <option key={m.id} value={m.id}>
                                {m.brand_name} ({m.generic_name})
                              </option>
                            ))}
                          </select>
                        )}
                        <input
                          type="text"
                          required
                          placeholder="e.g. Amoxicillin 500mg"
                          value={item.medicine_name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, medicine_name: val } : it));
                          }}
                          className="flex-1 px-2.5 h-9 rounded-lg border border-input bg-background font-bold text-foreground"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">Packaging Unit</label>
                      <input
                        type="text"
                        placeholder="Tablet, Strip, Box, Bottle"
                        value={item.unit_name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, unit_name: val } : it));
                        }}
                        className="w-full px-2.5 h-9 rounded-lg border border-input bg-background"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">Dosage</label>
                      <input
                        type="text"
                        value={item.dosage}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, dosage: val } : it));
                        }}
                        className="w-full px-2.5 h-9 rounded-lg border border-input bg-background"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">Frequency</label>
                      <input
                        type="text"
                        value={item.frequency}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, frequency: val } : it));
                        }}
                        className="w-full px-2.5 h-9 rounded-lg border border-input bg-background"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">Duration</label>
                      <input
                        type="text"
                        value={item.duration}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, duration: val } : it));
                        }}
                        className="w-full px-2.5 h-9 rounded-lg border border-input bg-background"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">Quantity</label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="1"
                          required
                          value={item.quantity}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 1;
                            setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, quantity: val } : it));
                          }}
                          className="w-full px-2.5 h-9 rounded-lg border border-input bg-background font-bold"
                        />
                        {formItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLineItem(idx)}
                            className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg"
                            title="Remove medication"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase">Patient Instructions</label>
                    <input
                      type="text"
                      placeholder="e.g. Take after meals with water."
                      value={item.instructions}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, instructions: val } : it));
                      }}
                      className="w-full px-2.5 h-8 rounded-lg border border-input bg-background text-xs"
                    />
                  </div>

                  {/* Quick Dosage / Sig Presets */}
                  <div className="pt-1.5 border-t border-border/50 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase mr-1">Sig Presets:</span>
                    {[
                      { label: 'OD', val: 'OD (Once daily)' },
                      { label: 'BD', val: 'BD (Twice daily)' },
                      { label: 'TDS', val: 'TDS (3 times daily)' },
                      { label: 'QID', val: 'QID (4 times daily)' },
                      { label: 'PRN', val: 'PRN (As needed)' },
                    ].map(p => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, frequency: p.val } : it))}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                          item.frequency.startsWith(p.label)
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-card text-foreground border-border hover:bg-muted'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                    <span className="text-muted-foreground/40">|</span>
                    {['Before meals', 'After meals', 'At bedtime'].map(timing => (
                      <button
                        key={timing}
                        type="button"
                        onClick={() => setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, instructions: `Take ${timing.toLowerCase()}` } : it))}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors ${
                          item.instructions.toLowerCase().includes(timing.toLowerCase())
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted'
                        }`}
                      >
                        {timing}
                      </button>
                    ))}
                    <span className="text-muted-foreground/40">|</span>
                    {['3 days', '5 days', '7 days', '10 days', '14 days', '30 days'].map(dur => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => setFormItems(prev => prev.map((it, i) => i === idx ? { ...it, duration: dur } : it))}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors ${
                          item.duration === dur
                            ? 'bg-purple-600 text-white border-purple-600'
                            : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted'
                        }`}
                      >
                        {dur}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-muted-foreground">Clinical Notes for Dispenser (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Dispense exact brand / advise hydration"
              value={rxNotes}
              onChange={(e) => setRxNotes(e.target.value)}
              className="w-full px-3.5 h-9 rounded-xl border border-input bg-background text-xs text-foreground"
            />
          </div>

          {selectedPatient?.allergies && (
            <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <ShieldAlert size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Recorded Patient Allergies:</strong> {selectedPatient.allergies}
              </span>
            </div>
          )}

          {hasSafetyWarnings && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-black text-rose-700 dark:text-rose-400">
                <AlertTriangle size={16} className="shrink-0" />
                <span>Clinical Safety Alert: Allergy / Drug-Drug Interaction Detected</span>
              </div>
              <ul className="space-y-1.5 text-rose-700 dark:text-rose-300">
                {allergyWarnings.map((w, i) => (
                  <li key={`alg-${i}`} className="flex items-start gap-1.5">
                    <span className="font-bold uppercase text-[10px] px-1.5 py-0.5 rounded bg-rose-600 text-white shrink-0">Allergy</span>
                    <span>
                      <strong>{w.medicineName}</strong> conflicts with <strong>{w.allergyTerm}</strong> — {w.reason}
                    </span>
                  </li>
                ))}
                {interactionWarnings.map((w, i) => (
                  <li key={`int-${i}`} className="flex items-start gap-1.5">
                    <span className={`font-bold uppercase text-[10px] px-1.5 py-0.5 rounded shrink-0 ${w.severity === 'high' ? 'bg-rose-600 text-white' : 'bg-amber-600 text-white'}`}>
                      Interaction
                    </span>
                    <span>
                      <strong>{w.drugA}</strong> + <strong>{w.drugB}</strong> — {w.reason}
                    </span>
                  </li>
                ))}
              </ul>
              <label className="flex items-center gap-2 pt-1.5 border-t border-rose-500/20 font-bold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={safetyConfirmed}
                  onChange={(e) => setSafetyConfirmed(e.target.checked)}
                  className="rounded border-rose-500 text-rose-600"
                />
                <span>I have reviewed these clinical warnings and confirm prescribing.</span>
              </label>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-muted text-foreground hover:bg-muted/80"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:opacity-90 shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <CheckCircle2 size={14} />
              <span>{saving ? 'Saving...' : 'Save & Queue Prescription'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => submitPrescription(true)}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <ShoppingCart size={14} />
              <span>Save & Open Dispensary POS</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

