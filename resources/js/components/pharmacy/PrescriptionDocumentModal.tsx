import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, ShoppingCart, X, ShieldCheck, Share2 } from 'lucide-react';
import { shareOrDownloadPrescriptionPdf } from '@/lib/prescription-pdf';
import { toast } from 'sonner';
import type { Prescription, PrescriptionItem } from '@/lib/pharmacy';
import type { Store } from '@/types';

interface PrescriptionDocumentModalProps {
  open: boolean;
  prescription: Prescription | null;
  items: PrescriptionItem[];
  store?: Partial<Store> | null;
  patient?: {
    id?: string;
    full_name?: string;
    phone?: string;
    patient_code?: string;
    age?: number | string;
    date_of_birth?: string;
    gender?: string;
  } | null;
  doctor?: {
    id?: string;
    name?: string;
    specialty?: string;
    clinic_name?: string;
    phone?: string;
    license_number?: string;
  } | null;
  onClose: () => void;
  onDispense?: (rx: Prescription) => void;
}

function computeAgeLabel(patient?: PrescriptionDocumentModalProps['patient']): string | null {
  if (!patient) return null;
  if (patient.age !== undefined && patient.age !== null && String(patient.age).trim() !== '') {
    return `${patient.age} yrs`;
  }
  if (patient.date_of_birth) {
    const dob = new Date(patient.date_of_birth);
    if (!Number.isNaN(dob.getTime())) {
      const diff = Date.now() - dob.getTime();
      const age = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
      if (age >= 0 && age < 130) return `${age} yrs`;
    }
  }
  return null;
}

export default function PrescriptionDocumentModal({
  open,
  prescription,
  items,
  store,
  patient,
  doctor,
  onClose,
  onDispense,
}: PrescriptionDocumentModalProps) {
  const [isSharing, setIsSharing] = useState(false);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('rx-printing');
    return () => {
      document.body.classList.remove('rx-printing');
    };
  }, [open]);

  if (!open || !prescription) return null;

  const issueDate = prescription.created_at
    ? new Date(prescription.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : new Date().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });

  const clinicName = store?.store_name || 'Medical & Pharmacy Dispensary';
  const patientName = prescription.patient_name || patient?.full_name || 'Walk-in Patient';
  const patientPhone = prescription.patient_phone || patient?.phone || '';
  const patientCode = patient?.patient_code || '';
  const ageLabel = computeAgeLabel(patient);
  const genderLabel = patient?.gender ? String(patient.gender) : '';
  const doctorName = prescription.doctor_name || doctor?.name || 'Attending Physician';
  const doctorSpecialty = doctor?.specialty || '';
  const doctorClinic = doctor?.clinic_name || '';

  const handleSharePdf = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const outcome = await shareOrDownloadPrescriptionPdf({
        prescription,
        items,
        store,
        patientName,
        patientPhone,
        patientCode,
        ageLabel,
        genderLabel,
        doctorName,
        doctorSpecialty,
        doctorClinic,
        issueDate,
      });
      if (outcome === 'downloaded') {
        toast.success(`${prescription.prescription_number}.pdf downloaded — ready to attach and share.`);
      }
    } catch (err) {
      console.error('Failed to generate prescription PDF:', err);
      toast.error('Could not generate prescription PDF.');
    } finally {
      setIsSharing(false);
    }
  };

  const modalContent = (
    <div className="rx-print-portal fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200 print:static print:inset-auto print:z-auto print:bg-white print:backdrop-blur-none print:block print:p-0 print:animate-none">
      <div className="bg-card border border-border rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh] print:bg-white print:border-0 print:rounded-none print:shadow-none print:max-w-none print:w-full print:max-h-none print:overflow-visible print:block">
        {/* Screen-only Top Bar */}
        <div className="rx-no-print print:hidden px-6 py-3.5 border-b border-border bg-muted/20 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-slate-900 text-white dark:bg-primary dark:text-primary-foreground font-serif font-bold text-sm flex items-center justify-center">
              &#8478;
            </span>
            <div>
              <p className="text-xs font-bold text-foreground">Official Prescription Document</p>
              <p className="text-[11px] font-mono text-muted-foreground">{prescription.prescription_number}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Sheet Wrapper */}
        <div className="overflow-y-auto bg-slate-100/80 dark:bg-muted/20 p-4 sm:p-6 print:overflow-visible print:bg-white print:p-0">
          {/* Printable International Prescription (Rx) Sheet */}
          <div
            id="rx-print-sheet"
            className="bg-white text-slate-900 rounded-xl border border-slate-200 shadow-sm p-8 sm:p-10 space-y-7 max-w-[760px] mx-auto print:border-0 print:rounded-none print:shadow-none print:p-0 print:max-w-none print:w-full"
          >
            {/* Header */}
            <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b-2 border-slate-900">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl border-2 border-slate-900 flex items-center justify-center shrink-0">
                  <span className="font-serif text-2xl font-bold text-slate-900 leading-none">&#8478;</span>
                </div>
                <div className="space-y-0.5">
                  <h2 className="text-xl font-black tracking-tight text-slate-900 uppercase">{clinicName}</h2>
                  {store?.location && <p className="text-xs text-slate-600">{store.location}</p>}
                  {store?.phone && <p className="text-xs text-slate-600">Tel: {store.phone}</p>}
                </div>
              </div>

              <div className="sm:text-right space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Medical Prescription</p>
                <p className="text-sm font-mono font-bold text-slate-900">{prescription.prescription_number}</p>
                <p className="text-xs text-slate-600">
                  Issue Date: <span className="font-semibold text-slate-900">{issueDate}</span>
                </p>
              </div>
            </header>

            {/* Patient & Prescriber Two-Column Clinical Block */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-slate-200 text-xs">
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Patient Information</p>
                <p className="text-base font-bold text-slate-900">{patientName}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                  {patientPhone && <span>Tel: {patientPhone}</span>}
                  {patientCode && <span>ID: {patientCode}</span>}
                  {(ageLabel || genderLabel) && (
                    <span>
                      {[ageLabel, genderLabel ? genderLabel.charAt(0).toUpperCase() + genderLabel.slice(1) : '']
                        .filter(Boolean)
                        .join(' • ')}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 sm:border-l sm:border-slate-200 sm:pl-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Prescribing Physician</p>
                <p className="text-base font-bold text-slate-900">
                  {doctorName.startsWith('Dr.') ? doctorName : `Dr. ${doctorName}`}
                </p>
                <div className="space-y-0.5 text-slate-600">
                  {(doctorSpecialty || doctorClinic) && (
                    <p>{[doctorSpecialty, doctorClinic].filter(Boolean).join(' — ')}</p>
                  )}
                  <p>
                    Diagnosis:{' '}
                    <span className="font-semibold text-slate-800">
                      {prescription.diagnosis || 'General Clinical Evaluation'}
                    </span>
                  </p>
                </div>
              </div>
            </section>

            {/* Medications (Rx) Table */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-serif text-lg font-bold text-slate-900">&#8478;</span>
                  <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-slate-700">
                    Prescribed Medications
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              <div className="border border-slate-300 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-300 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      <th className="py-2.5 px-3 w-8 text-center">#</th>
                      <th className="py-2.5 px-3">Medication (Brand / Generic)</th>
                      <th className="py-2.5 px-3">Dosage &amp; Regimen</th>
                      <th className="py-2.5 px-3">Directions (Sig.)</th>
                      <th className="py-2.5 px-3 text-right w-24">Quantity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 px-4 text-center text-slate-500 italic">
                          No medications recorded on this prescription.
                        </td>
                      </tr>
                    ) : (
                      items.map((item, idx) => (
                        <tr key={item.id || idx} className="align-top">
                          <td className="py-3 px-3 text-center font-mono text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-3">
                            <p className="font-bold text-slate-900 text-sm leading-snug">{item.medicine_name}</p>
                            {item.generic_name && (
                              <p className="text-[11px] italic text-slate-500 mt-0.5">{item.generic_name}</p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            <p className="font-semibold text-slate-900">
                              {[item.dosage, item.frequency].filter(Boolean).join(' • ') || 'As directed'}
                            </p>
                            {item.duration && (
                              <p className="text-[11px] text-slate-500 mt-0.5">Duration: {item.duration}</p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            {item.instructions ? (
                              <p className="font-medium text-slate-800">{item.instructions}</p>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <p className="font-bold text-slate-900 text-sm">{item.quantity}</p>
                            <p className="text-[11px] text-slate-500">{item.unit_name}</p>
                            {Number(item.dispensed_quantity || 0) > 0 && (
                              <p className="text-[10px] font-semibold text-amber-700 mt-0.5">
                                Dispensed: {item.dispensed_quantity} • Rem: {Math.max(0, Number((Number(item.quantity) - Number(item.dispensed_quantity || 0)).toFixed(3)))}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Clinical Notes if present */}
            {prescription.notes && (
              <section className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Clinical Notes</p>
                <p className="text-slate-700">{prescription.notes}</p>
              </section>
            )}

            {/* Footer / Signature & Safety Note */}
            <footer className="pt-8 mt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="space-y-1.5 max-w-md text-[11px] text-slate-500">
                <p className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-slate-600" />
                  Pharmacy Dispensing &amp; Safety Notice
                </p>
                <p>
                  Take medications strictly as prescribed. Verify patient identity, allergies, and expiry dates prior to dispensing.
                </p>
                <p className="text-[10px] text-slate-400 pt-1">
                  Status: <span className="uppercase font-semibold text-slate-600">{prescription.status}</span>
                </p>
              </div>

              <div className="sm:text-right min-w-[210px] pt-4 sm:pt-0">
                <div className="border-b border-slate-400 h-10 mb-1.5" />
                <p className="text-xs font-bold text-slate-900">
                  {doctorName.startsWith('Dr.') ? doctorName : `Dr. ${doctorName}`}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">
                  Prescriber Signature &amp; Stamp
                </p>
              </div>
            </footer>
          </div>
        </div>

        {/* Screen-only Action Footer */}
        <div className="rx-no-print print:hidden px-6 py-4 border-t border-border bg-card flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2.5 rounded-xl text-xs font-bold border border-border bg-muted/50 hover:bg-muted text-foreground flex items-center gap-2 transition-colors"
            >
              <Printer size={15} />
              <span>Print Prescription</span>
            </button>
            <button
              type="button"
              onClick={handleSharePdf}
              disabled={isSharing}
              className="px-4 py-2.5 rounded-xl text-xs font-bold border border-border bg-muted/50 hover:bg-muted text-foreground flex items-center gap-2 transition-colors disabled:opacity-60"
            >
              <Share2 size={15} />
              <span>{isSharing ? 'Preparing PDF...' : 'Share Prescription'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-muted text-foreground hover:bg-muted/80 transition-colors"
            >
              Close
            </button>
            {(prescription.status === 'pending' || prescription.status === 'partially_dispensed') && onDispense && (
              <button
                type="button"
                onClick={() => onDispense(prescription)}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md flex items-center gap-1.5 transition-colors"
              >
                <ShoppingCart size={14} />
                <span>{prescription.status === 'partially_dispensed' ? 'Dispense Remaining' : 'Proceed to Dispense'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

