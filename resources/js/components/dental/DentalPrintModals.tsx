import React from 'react';
import { Printer, AlertTriangle, X } from 'lucide-react';
import type {
  Store,
  Patient,
  DentalTreatment,
  DentalChartEntry,
  DentalLabOrder,
  DentalConsent,
  TreatmentLineItem,
  Appointment,
  DentalTreatmentPlan,
} from '@/types';

interface BasePrintProps {
  store: Store | null;
  patient?: Patient | null;
  onClose: () => void;
  formatCurrency: (n: number) => string;
}

const ClinicHeader: React.FC<{
  store: Store | null;
  docTitle: string;
  docNumber?: string;
  docDate?: string;
}> = ({ store, docTitle, docNumber, docDate }) => {
  const clinicName = store?.store_name || (store as any)?.name || 'Dental Clinic';
  return (
    <div className="flex items-start justify-between border-b-2 border-gray-900 pb-4">
      <div>
        <h1 className="text-xl font-black text-gray-900 uppercase tracking-tight">{clinicName}</h1>
        <p className="text-xs text-gray-600 mt-0.5">{store?.location || 'Dental Care & Clinical Center'}</p>
        <p className="text-xs text-gray-600">Tel: {store?.phone || '—'}</p>
      </div>
      <div className="text-right">
        <span className="text-[11px] font-black text-cyan-700 uppercase tracking-widest block">{docTitle}</span>
        {docNumber && <span className="text-sm font-mono font-bold text-gray-900 block mt-0.5">{docNumber}</span>}
        {docDate && <span className="text-xs text-gray-500 block mt-0.5">{docDate}</span>}
      </div>
    </div>
  );
};

const AllergyBanner: React.FC<{ patient?: Patient | null }> = ({ patient }) => {
  if (!patient?.allergies && !patient?.medical_history) return null;
  return (
    <div className="bg-rose-50 border border-rose-300 rounded-lg p-2.5 text-xs text-rose-900 flex items-start gap-2">
      <AlertTriangle size={14} className="text-rose-600 shrink-0 mt-0.5" />
      <div>
        {patient.allergies && (
          <div>
            <strong>ALLERGY ALERT:</strong> {patient.allergies}
          </div>
        )}
        {patient.medical_history && (
          <div className="text-[11px] text-rose-800 mt-0.5">
            <strong>Medical History:</strong> {patient.medical_history}
          </div>
        )}
      </div>
    </div>
  );
};

const ClinicFooter: React.FC<{
  store: Store | null;
  showPatientSign?: boolean;
  doctorName?: string | null;
  doctorLicense?: string | null;
}> = ({ store, showPatientSign = false, doctorName, doctorLicense }) => {
  const clinicName = store?.store_name || (store as any)?.name || 'our dental clinic';
  return (
    <div className="pt-5 border-t border-gray-300 space-y-4">
      <div className="flex justify-between items-end gap-6 text-xs text-gray-600">
        {showPatientSign ? (
          <div>
            <div className="border-b border-gray-400 w-44 mb-1" />
            <span className="text-[10px] uppercase font-bold text-gray-500 block">Patient / Guardian Signature</span>
          </div>
        ) : (
          <div>
            <p className="font-medium italic">Thank you for visiting {clinicName}.</p>
            <p className="text-[10px] text-gray-400 mt-0.5">Retain this clinical document for your records.</p>
          </div>
        )}
        <div className="text-right">
          <div className="border-b border-gray-400 w-44 mb-1 ml-auto" />
          <span className="text-[10px] uppercase font-bold text-gray-500 block">
            {doctorName ? `${doctorName}` : 'Attending Dentist Signature'}
          </span>
          {doctorLicense && (
            <span className="text-[10px] text-gray-500 block">Lic #: {doctorLicense}</span>
          )}
        </div>
      </div>
      <div className="text-center border-t border-dashed border-gray-200 pt-2 text-[10px] font-semibold tracking-wide text-gray-400">
        Powered by Maaldhis
      </div>
    </div>
  );
};

const ModalActions: React.FC<{ onClose: () => void; label?: string }> = ({ onClose, label = 'Print Document' }) => (
  <div className="flex justify-end gap-3 pt-4 border-t print:hidden">
    <button
      type="button"
      onClick={onClose}
      className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-xs font-bold hover:bg-gray-200 flex items-center gap-1"
    >
      <X size={14} /> Close
    </button>
    <button
      type="button"
      onClick={() => window.print()}
      className="px-5 py-2 rounded-lg bg-cyan-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-cyan-700 shadow-sm"
    >
      <Printer size={14} /> {label}
    </button>
  </div>
);

function parseLines(raw: any): TreatmentLineItem[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * 1. Dental Invoice & Official Clinical Treatment Receipt
 */
export const PrintableDentalInvoiceModal: React.FC<
  BasePrintProps & {
    treatment: DentalTreatment;
    title?: string;
    onOpenRxPrint?: (treatment: DentalTreatment) => void;
  }
> = ({ store, patient, treatment, onClose, formatCurrency, title = 'DENTAL INVOICE & CLINICAL RECEIPT', onOpenRxPrint }) => {
  const lines = parseLines(treatment.items_detail);
  const dateStr = String(treatment.performed_at || treatment.created_at || '').split('T')[0].split(' ')[0];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white text-black rounded-2xl max-w-2xl w-full p-8 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto print:p-0 print:shadow-none print:max-w-none"
        onClick={(e) => e.stopPropagation()}
      >
        <ClinicHeader store={store} docTitle={title} docNumber={treatment.invoice_no} docDate={dateStr} />

        <div className="grid grid-cols-2 gap-4 text-xs bg-gray-50 p-4 rounded-xl border border-gray-200">
          <div>
            <span className="font-bold text-gray-500 uppercase tracking-wider block">Patient Information</span>
            <span className="text-sm font-bold text-gray-900 block mt-0.5">{patient?.full_name || treatment.patient_name}</span>
            {patient?.patient_code && <span className="text-gray-600 block">ID: {patient.patient_code}</span>}
            {patient?.phone && <span className="text-gray-600 block">Tel: {patient.phone}</span>}
            {(patient?.gender || patient?.age) && (
              <span className="text-gray-600 block capitalize">
                {[patient.gender, patient.age ? `${patient.age} yrs` : null].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
          <div className="text-right">
            <span className="font-bold text-gray-500 uppercase tracking-wider block">Attending Dentist</span>
            <span className="text-sm font-bold text-gray-900 block mt-0.5">{treatment.doctor_name || 'Dr. On Duty'}</span>
            {treatment.doctor_license && <span className="text-gray-600 block">License #: {treatment.doctor_license}</span>}
            {treatment.tooth_numbers && <span className="text-gray-600 block mt-0.5">Teeth: #{treatment.tooth_numbers}</span>}
            {treatment.cdt_codes && <span className="text-gray-600 block">CDT: {treatment.cdt_codes}</span>}
          </div>
        </div>

        <AllergyBanner patient={patient} />

        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b-2 border-gray-900 text-gray-700">
              <th className="py-2 font-bold uppercase">Procedure / Supply</th>
              <th className="py-2 font-bold uppercase text-center">CDT</th>
              <th className="py-2 font-bold uppercase text-center">Tooth #</th>
              <th className="py-2 font-bold uppercase text-center">Qty</th>
              <th className="py-2 font-bold uppercase text-right">Fee</th>
              <th className="py-2 font-bold uppercase text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {lines.length > 0 ? (
              lines.map((line, idx) => (
                <tr key={line.id || idx}>
                  <td className="py-2.5 font-semibold text-gray-900">
                    <div>{line.name}</div>
                    <div className="text-[10px] text-gray-500 uppercase">
                      {line.type === 'service' ? 'Clinical Procedure' : 'Dental Supply'}
                      {line.category ? ` · ${line.category}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 text-center font-mono text-gray-600">{line.cdt_code || '—'}</td>
                  <td className="py-2.5 text-center font-mono font-bold text-gray-800">{line.tooth_number || '—'}</td>
                  <td className="py-2.5 text-center font-bold text-gray-800">{line.quantity}</td>
                  <td className="py-2.5 text-right text-gray-700">{formatCurrency(line.unit_price)}</td>
                  <td className="py-2.5 text-right font-bold text-gray-900">{formatCurrency(line.total)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="py-2.5 font-semibold text-gray-900">
                  <div>{treatment.procedure_name}</div>
                  {treatment.category && <div className="text-[10px] text-gray-500">{treatment.category}</div>}
                </td>
                <td className="py-2.5 text-center font-mono text-gray-600">{treatment.cdt_codes || '—'}</td>
                <td className="py-2.5 text-center font-mono font-bold text-gray-800">{treatment.tooth_numbers || '—'}</td>
                <td className="py-2.5 text-center font-bold text-gray-800">1</td>
                <td className="py-2.5 text-right text-gray-700">{formatCurrency(treatment.cost)}</td>
                <td className="py-2.5 text-right font-bold text-gray-900">{formatCurrency(treatment.cost)}</td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="flex justify-end text-xs">
          <div className="w-64 space-y-1.5 border-t-2 border-gray-900 pt-2">
            <div className="flex justify-between text-gray-600">
              <span>Gross Subtotal:</span>
              <span>{formatCurrency(treatment.cost || treatment.total_amount)}</span>
            </div>
            {treatment.discount > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>Discount:</span>
                <span>-{formatCurrency(treatment.discount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-sm text-gray-900 border-t pt-1">
              <span>Grand Total:</span>
              <span>{formatCurrency(treatment.total_amount)}</span>
            </div>
            <div className="flex justify-between font-bold text-emerald-700">
              <span>Paid ({treatment.payment_method || 'Cash'}):</span>
              <span>{formatCurrency(treatment.paid_amount)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm border-t pt-1">
              <span className={treatment.balance_amount > 0 ? 'text-rose-600' : 'text-gray-700'}>Balance Due:</span>
              <span className={treatment.balance_amount > 0 ? 'text-rose-600' : 'text-gray-700'}>
                {formatCurrency(treatment.balance_amount)}
              </span>
            </div>
          </div>
        </div>

        {(treatment.diagnosis || treatment.prescription || treatment.consent_signed) && (
          <div className="space-y-2.5 text-xs">
            {treatment.diagnosis && (
              <div className="border border-gray-200 p-3 rounded-xl bg-gray-50">
                <span className="font-bold text-gray-700 uppercase tracking-wider block mb-0.5">
                  Clinical Diagnosis {treatment.icd_codes ? `(ICD-10: ${treatment.icd_codes})` : ''}
                </span>
                <p className="text-gray-800 italic">{treatment.diagnosis}</p>
              </div>
            )}
            {treatment.prescription && (
              <div className="border border-gray-300 p-3 rounded-xl bg-gray-50">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-cyan-800 uppercase tracking-wider font-mono">Rx / Dental Prescription</span>
                  {onOpenRxPrint && (
                    <button
                      type="button"
                      onClick={() => onOpenRxPrint(treatment)}
                      className="text-[10px] font-bold text-cyan-700 underline print:hidden"
                    >
                      Print Standalone Rx
                    </button>
                  )}
                </div>
                <p className="font-mono text-gray-800 whitespace-pre-wrap">{treatment.prescription}</p>
              </div>
            )}
            {treatment.consent_signed && (
              <div className="text-[11px] text-emerald-700 font-semibold">
                ✓ Informed Consent Signed & Recorded
              </div>
            )}
          </div>
        )}

        <ClinicFooter
          store={store}
          showPatientSign
          doctorName={treatment.doctor_name}
          doctorLicense={treatment.doctor_license}
        />

        <ModalActions onClose={onClose} label="Print Invoice / Receipt" />
      </div>
    </div>
  );
};

/**
 * 2. Standalone Printable Dental Prescription (Rx)
 */
export const PrintableDentalRxModal: React.FC<
  Omit<BasePrintProps, 'formatCurrency'> & {
    treatment: DentalTreatment;
  }
> = ({ store, patient, treatment, onClose }) => {
  const dateStr = String(treatment.performed_at || treatment.created_at || '').split('T')[0].split(' ')[0];
  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white text-black rounded-2xl max-w-xl w-full p-8 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto print:p-0 print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <ClinicHeader store={store} docTitle="DENTAL PRESCRIPTION (Rx)" docNumber={treatment.invoice_no} docDate={dateStr} />

        <div className="grid grid-cols-2 gap-4 text-xs bg-gray-50 p-4 rounded-xl border border-gray-200">
          <div>
            <span className="font-bold text-gray-500 uppercase block">Patient</span>
            <strong className="text-sm">{patient?.full_name || treatment.patient_name}</strong>
            {patient?.patient_code && <span className="block text-gray-600">ID: {patient.patient_code}</span>}
            {(patient?.age || patient?.gender) && (
              <span className="block text-gray-600 capitalize">
                {[patient.age ? `${patient.age} yrs` : null, patient.gender].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
          <div className="text-right">
            <span className="font-bold text-gray-500 uppercase block">Prescribing Dentist</span>
            <strong className="text-sm">{treatment.doctor_name || 'Dental Practitioner'}</strong>
            {treatment.doctor_license && <span className="block text-gray-600">License #: {treatment.doctor_license}</span>}
            {treatment.tooth_numbers && <span className="block text-gray-600">Tooth Ref: #{treatment.tooth_numbers}</span>}
          </div>
        </div>

        <AllergyBanner patient={patient} />

        <div className="border-2 border-gray-900 rounded-xl p-5 min-h-[180px] space-y-3">
          <div className="text-2xl font-serif font-black text-cyan-800">℞</div>
          {treatment.diagnosis && (
            <p className="text-xs text-gray-600">
              <strong>Diagnosis:</strong> {treatment.diagnosis}
            </p>
          )}
          <div className="font-mono text-sm text-gray-900 whitespace-pre-wrap leading-relaxed pt-1">
            {treatment.prescription || 'No medication instructions specified.'}
          </div>
        </div>

        <ClinicFooter store={store} doctorName={treatment.doctor_name} doctorLicense={treatment.doctor_license} />
        <ModalActions onClose={onClose} label="Print Rx" />
      </div>
    </div>
  );
};

/**
 * 3. Printable Dental Treatment Plan & Cost Estimate
 */
export const PrintableTreatmentPlanModal: React.FC<
  BasePrintProps & {
    entries: DentalChartEntry[];
    doctorName?: string;
    doctorLicense?: string;
    servicePrices?: Record<string, number>;
  }
> = ({ store, patient, entries, doctorName, doctorLicense, onClose, formatCurrency }) => {
  const planned = entries.filter((e) => e.treatment_plan && e.treatment_plan.trim() !== '');
  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white text-black rounded-2xl max-w-2xl w-full p-8 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto print:p-0 print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <ClinicHeader
          store={store}
          docTitle="TREATMENT PLAN & CLINICAL SUMMARY"
          docNumber={patient?.patient_code || undefined}
          docDate={new Date().toISOString().split('T')[0]}
        />

        <div className="grid grid-cols-2 gap-4 text-xs bg-gray-50 p-4 rounded-xl border border-gray-200">
          <div>
            <span className="font-bold text-gray-500 uppercase block">Patient</span>
            <strong className="text-sm">{patient?.full_name || 'Patient'}</strong>
            {patient?.phone && <span className="block text-gray-600">Tel: {patient.phone}</span>}
          </div>
          <div className="text-right">
            <span className="font-bold text-gray-500 uppercase block">Examining Dentist</span>
            <strong className="text-sm">{doctorName || patient?.assigned_doctor_name || 'General Dentist'}</strong>
            {doctorLicense && <span className="block text-gray-600">License #: {doctorLicense}</span>}
          </div>
        </div>

        <AllergyBanner patient={patient} />

        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b-2 border-gray-900">
              <th className="py-2 font-bold uppercase">Tooth (Univ / FDI)</th>
              <th className="py-2 font-bold uppercase">Surfaces</th>
              <th className="py-2 font-bold uppercase">Condition / Diagnosis</th>
              <th className="py-2 font-bold uppercase">CDT</th>
              <th className="py-2 font-bold uppercase">Planned Procedure</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {planned.length > 0 ? (
              planned.map((e) => (
                <tr key={e.id || `${e.dentition_type}-${e.tooth_number}`}>
                  <td className="py-2.5 font-mono font-bold">
                    #{e.tooth_code || e.tooth_number} {e.fdi_number ? `(FDI ${e.fdi_number})` : ''}
                  </td>
                  <td className="py-2.5 font-mono">{e.surface || (Array.isArray(e.surfaces) ? e.surfaces.join(',') : '—')}</td>
                  <td className="py-2.5">
                    <span className="capitalize font-semibold">{e.condition_status.replace('_', ' ')}</span>
                    {e.diagnosis && <div className="text-gray-600">{e.diagnosis}</div>}
                    {e.icd_code && <div className="text-[10px] font-mono text-gray-500">ICD-10: {e.icd_code}</div>}
                  </td>
                  <td className="py-2.5 font-mono">{e.cdt_code || '—'}</td>
                  <td className="py-2.5 font-semibold text-gray-900">{e.treatment_plan}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="py-6 text-center text-gray-500">
                  No planned procedures recorded on the odontogram yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="text-[11px] text-gray-600 bg-gray-50 p-3 rounded-lg border border-gray-200">
          <strong>Note:</strong> Final fees are itemized upon procedure confirmation in Dental Billing ({formatCurrency(0).replace(/[\d.,]/g, '')} currency).
        </div>

        <ClinicFooter store={store} showPatientSign doctorName={doctorName || patient?.assigned_doctor_name} doctorLicense={doctorLicense} />
        <ModalActions onClose={onClose} label="Print Treatment Plan" />
      </div>
    </div>
  );
};

/**
 * 4a. Printable Dental Lab Work Order
 */
export const PrintableLabOrderModal: React.FC<
  BasePrintProps & {
    order: DentalLabOrder;
  }
> = ({ store, patient, order, onClose, formatCurrency }) => (
  <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
    <div
      className="bg-white text-black rounded-2xl max-w-xl w-full p-8 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto print:p-0 print:shadow-none"
      onClick={(e) => e.stopPropagation()}
    >
      <ClinicHeader store={store} docTitle="DENTAL LAB WORK ORDER" docNumber={order.order_no} docDate={order.sent_date || order.created_at.split('T')[0]} />

      <div className="grid grid-cols-2 gap-4 text-xs bg-gray-50 p-4 rounded-xl border border-gray-200">
        <div>
          <span className="font-bold text-gray-500 uppercase block">Patient</span>
          <strong className="text-sm">{order.patient_name}</strong>
          {patient?.patient_code && <span className="block text-gray-600">ID: {patient.patient_code}</span>}
        </div>
        <div className="text-right">
          <span className="font-bold text-gray-500 uppercase block">Dental Laboratory</span>
          <strong className="text-sm">{order.lab_name}</strong>
          <span className="block text-gray-600">Doctor: {order.doctor_name || 'General Dentist'}</span>
        </div>
      </div>

      <table className="w-full text-xs border border-gray-200 rounded-xl overflow-hidden">
        <tbody className="divide-y divide-gray-200">
          <tr>
            <td className="py-2.5 px-3 font-bold bg-gray-50 w-40">Prosthetic / Appliance</td>
            <td className="py-2.5 px-3 font-semibold">{order.prosthetic_type}</td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-bold bg-gray-50">Tooth Numbers</td>
            <td className="py-2.5 px-3 font-mono">{order.tooth_numbers || '—'}</td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-bold bg-gray-50">Shade</td>
            <td className="py-2.5 px-3 font-mono font-bold">{order.shade || '—'}</td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-bold bg-gray-50">Sent / Due Date</td>
            <td className="py-2.5 px-3">Sent: {order.sent_date || '—'} · Due: {order.due_date || '—'}</td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-bold bg-gray-50">Lab Fee</td>
            <td className="py-2.5 px-3 font-bold">{formatCurrency(order.cost || 0)}</td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-bold bg-gray-50">Technical Instructions</td>
            <td className="py-2.5 px-3 whitespace-pre-wrap">{order.instructions || 'Standard fabrication.'}</td>
          </tr>
        </tbody>
      </table>

      <ClinicFooter store={store} doctorName={order.doctor_name} />
      <ModalActions onClose={onClose} label="Print Lab Order" />
    </div>
  </div>
);

/**
 * 4b. Printable Patient Informed Consent Form
 */
export const PrintableConsentModal: React.FC<
  Omit<BasePrintProps, 'formatCurrency'> & {
    consent: DentalConsent;
  }
> = ({ store, patient, consent, onClose }) => (
  <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
    <div
      className="bg-white text-black rounded-2xl max-w-xl w-full p-8 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto print:p-0 print:shadow-none"
      onClick={(e) => e.stopPropagation()}
    >
      <ClinicHeader
        store={store}
        docTitle="PATIENT INFORMED CONSENT"
        docNumber={patient?.patient_code || undefined}
        docDate={(consent.signed_at || consent.created_at).split('T')[0]}
      />

      <AllergyBanner patient={patient} />

      <div className="text-xs space-y-3 leading-relaxed">
        <p>
          <strong>Patient:</strong> {consent.patient_name} &nbsp;|&nbsp; <strong>Clinician:</strong> {consent.doctor_name || 'Attending Dentist'}
        </p>
        <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg">
          <strong className="block uppercase text-gray-600 mb-1">Proposed Procedure(s)</strong>
          <p className="font-semibold text-gray-900">{consent.procedure_summary}</p>
        </div>
        <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg">
          <strong className="block uppercase text-gray-600 mb-1">Risks, Benefits & Alternatives Disclosed</strong>
          <p className="whitespace-pre-wrap text-gray-800">{consent.risks_disclosed}</p>
        </div>
        <p className="text-gray-700">
          I confirm that I have had the opportunity to ask questions regarding the proposed dental treatment, anesthesia, risks, and alternatives, and I voluntarily consent to proceed.
        </p>
        <p className="text-gray-700">
          <strong>Signed By:</strong> {consent.patient_signature_name || consent.patient_name}
          {consent.witness_name ? ` · Witness: ${consent.witness_name}` : ''}
        </p>
      </div>

      <ClinicFooter store={store} showPatientSign doctorName={consent.doctor_name} />
      <ModalActions onClose={onClose} label="Print Consent Form" />
    </div>
  </div>
);

/**
 * 5. Printable Patient Account Statement (Debit + / Credit - Running Balance)
 */
export const PrintablePatientStatementModal: React.FC<
  BasePrintProps & {
    treatments: DentalTreatment[];
    payments: Array<{ id: string; amount: number; method?: string; reference?: string; created_at: string }>;
  }
> = ({ store, patient, treatments, payments, onClose, formatCurrency }) => {
  type LedgerRow = { date: string; ref: string; desc: string; debit: number; credit: number };

  const rows: LedgerRow[] = [];
  treatments.forEach((t) => {
    rows.push({
      date: String(t.performed_at || t.created_at).split('T')[0].split(' ')[0],
      ref: t.invoice_no || 'TREATMENT',
      desc: `${t.procedure_name}${t.tooth_numbers ? ` (#${t.tooth_numbers})` : ''}`,
      debit: Number(t.total_amount || 0),
      credit: 0,
    });
  });
  payments.forEach((p) => {
    rows.push({
      date: String(p.created_at).split('T')[0].split(' ')[0],
      ref: p.reference || 'PAYMENT',
      desc: `Payment Received (${(p.method || 'cash').toUpperCase()})`,
      debit: 0,
      credit: Number(p.amount || 0),
    });
  });

  rows.sort((a, b) => a.date.localeCompare(b.date));

  let running = 0;
  const computed = rows.map((r) => {
    running = Math.round((running + r.debit - r.credit) * 100) / 100;
    return { ...r, balance: running };
  });

  const totalDebit = computed.reduce((s, r) => s + r.debit, 0);
  const totalCredit = computed.reduce((s, r) => s + r.credit, 0);
  const outstanding = Math.max(0, Math.round((totalDebit - totalCredit) * 100) / 100);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white text-black rounded-2xl max-w-2xl w-full p-8 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto print:p-0 print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <ClinicHeader
          store={store}
          docTitle="PATIENT ACCOUNT STATEMENT"
          docNumber={patient?.patient_code || undefined}
          docDate={new Date().toISOString().split('T')[0]}
        />

        <div className="grid grid-cols-2 gap-4 text-xs bg-gray-50 p-4 rounded-xl border border-gray-200">
          <div>
            <span className="font-bold text-gray-500 uppercase block">Patient</span>
            <strong className="text-sm">{patient?.full_name || 'Patient'}</strong>
            {patient?.phone && <span className="block text-gray-600">Tel: {patient.phone}</span>}
          </div>
          <div className="text-right">
            <span className="font-bold text-gray-500 uppercase block">Current Outstanding Balance</span>
            <strong className={`text-base ${outstanding > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              {formatCurrency(outstanding)}
            </strong>
          </div>
        </div>

        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b-2 border-gray-900">
              <th className="py-2 font-bold uppercase">Date</th>
              <th className="py-2 font-bold uppercase">Ref #</th>
              <th className="py-2 font-bold uppercase">Description</th>
              <th className="py-2 font-bold uppercase text-right">Debit (+)</th>
              <th className="py-2 font-bold uppercase text-right">Credit (-)</th>
              <th className="py-2 font-bold uppercase text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {computed.length > 0 ? (
              computed.map((r, i) => (
                <tr key={i}>
                  <td className="py-2 font-mono">{r.date}</td>
                  <td className="py-2 font-mono font-bold">{r.ref}</td>
                  <td className="py-2">{r.desc}</td>
                  <td className="py-2 text-right font-semibold">{r.debit > 0 ? formatCurrency(r.debit) : '—'}</td>
                  <td className="py-2 text-right font-semibold text-emerald-700">{r.credit > 0 ? formatCurrency(r.credit) : '—'}</td>
                  <td className="py-2 text-right font-bold">{formatCurrency(r.balance)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="py-6 text-center text-gray-500">No ledger transactions recorded.</td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="flex justify-end text-xs">
          <div className="w-64 space-y-1 border-t-2 border-gray-900 pt-2">
            <div className="flex justify-between">
              <span className="text-gray-600">Total Billed (Debit):</span>
              <span className="font-bold">{formatCurrency(totalDebit)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Total Paid (Credit):</span>
              <span className="font-bold">{formatCurrency(totalCredit)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm border-t pt-1">
              <span>Current Outstanding Balance:</span>
              <span className={outstanding > 0 ? 'text-rose-600' : 'text-emerald-700'}>{formatCurrency(outstanding)}</span>
            </div>
          </div>
        </div>

        <ClinicFooter store={store} />
        <ModalActions onClose={onClose} label="Print Statement" />
      </div>
    </div>
  );
};

/**
 * 7. International-Standard Clinical Patient File (Dossier) Print Modal
 */
export const PrintablePatientFileModal: React.FC<
  BasePrintProps & {
    chartEntries?: DentalChartEntry[];
    treatmentPlans?: DentalTreatmentPlan[];
    appointments?: Appointment[];
    treatments?: DentalTreatment[];
    prescriptions?: any[];
    labOrders?: DentalLabOrder[];
    consents?: DentalConsent[];
    recallDate?: string | null;
  }
> = ({
  store,
  patient,
  chartEntries = [],
  treatmentPlans = [],
  appointments = [],
  treatments = [],
  prescriptions = [],
  labOrders = [],
  consents = [],
  recallDate,
  onClose,
  formatCurrency,
}) => {
  if (!patient) return null;

  const clinicName = store?.store_name || (store as any)?.name || 'Dental Clinic';
  const printTimestamp = new Date().toISOString().replace('T', ' ').substring(0, 16);
  const regDate = patient.created_at ? String(patient.created_at).split('T')[0] : '—';
  const effectiveRecall = recallDate || (patient.next_recall_date ? String(patient.next_recall_date).split('T')[0] : null);

  const notedTeeth = chartEntries.filter(
    (c) => (c.condition && c.condition.toLowerCase() !== 'healthy') || (c.notes && c.notes.trim() !== '')
  );

  const totalInvoiced = treatments.reduce((s, t) => s + Number(t.total || 0), 0);
  const totalPaid = treatments.reduce((s, t) => s + Number(t.paid_amount || 0), 0);
  const totalRemaining = Math.max(0, totalInvoiced - totalPaid);

  const escapeHtml = (val: unknown) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const handlePrintA4 = () => {
    const printWin = window.open('', '_blank', 'width=960,height=800');
    if (!printWin) {
      window.print();
      return;
    }

    const teethRows = notedTeeth.length === 0
      ? '<tr><td colspan="4" class="empty">No abnormal tooth findings or clinical tooth notes recorded.</td></tr>'
      : notedTeeth.map((t) => `
          <tr>
            <td class="mono bold">Tooth #${escapeHtml(t.tooth_number)}</td>
            <td class="bold">${escapeHtml(t.condition || '—')}</td>
            <td>${escapeHtml(t.surface || '—')}</td>
            <td>${escapeHtml(t.notes || '—')}</td>
          </tr>
        `).join('');

    const planRows = treatmentPlans.length === 0
      ? '<tr><td colspan="4" class="empty">No active treatment plans recorded.</td></tr>'
      : treatmentPlans.map((p: any) => `
          <tr>
            <td class="bold">${escapeHtml(p.title || p.name || 'Treatment Plan')}</td>
            <td>${escapeHtml(p.phase || p.status || 'Active')}</td>
            <td class="right mono">${formatCurrency(Number(p.estimated_cost || p.total_cost || 0))}</td>
            <td>${escapeHtml(p.notes || p.description || '—')}</td>
          </tr>
        `).join('');

    const apptRows = appointments.length === 0
      ? '<tr><td colspan="4" class="empty">No appointments recorded.</td></tr>'
      : appointments.slice(0, 12).map((a: any) => `
          <tr>
            <td class="mono">${escapeHtml(String(a.appointment_date || a.scheduled_at || '').replace('T', ' ').substring(0, 16))}</td>
            <td>${escapeHtml(a.doctor_name || a.dentist_name || '—')}${a.chair_name ? ` · ${escapeHtml(a.chair_name)}` : ''}</td>
            <td>${escapeHtml(a.reason || a.notes || a.visit_type || 'Clinical Visit')}</td>
            <td class="upper bold">${escapeHtml(a.status || 'scheduled')}</td>
          </tr>
        `).join('');

    const procRows = treatments.length === 0
      ? '<tr><td colspan="6" class="empty">No procedures or clinical invoices recorded.</td></tr>'
      : treatments.slice(0, 15).map((tr) => {
          const lines = parseLines(tr.treatment_items || tr.items);
          const desc = lines.length > 0
            ? lines.map((l) => `${l.name} (x${l.qty})`).join(', ')
            : (tr.diagnosis || tr.notes || 'Clinical Procedure');
          return `
            <tr>
              <td class="mono">${escapeHtml(String(tr.treated_at || tr.created_at || '').split('T')[0])}</td>
              <td class="mono bold">${escapeHtml(tr.invoice_no || '—')}</td>
              <td>${escapeHtml(desc)}</td>
              <td class="upper">${escapeHtml(tr.status || 'completed')}</td>
              <td class="right mono">${formatCurrency(Number(tr.total || 0))}</td>
              <td class="right mono bold">${formatCurrency(Number(tr.balance_amount ?? Math.max(0, Number(tr.total || 0) - Number(tr.paid_amount || 0))))}</td>
            </tr>
          `;
        }).join('');

    const rxRows = prescriptions.length === 0
      ? '<tr><td colspan="3" class="empty">No prescriptions recorded.</td></tr>'
      : prescriptions.slice(0, 10).map((rx: any) => `
          <tr>
            <td class="mono">${escapeHtml(String(rx.created_at || rx.prescribed_at || '').split('T')[0])}</td>
            <td class="bold">${escapeHtml(rx.rx_number || rx.invoice_no || 'Rx')}</td>
            <td>${escapeHtml(rx.notes || rx.diagnosis || 'Clinical Prescription')} (${escapeHtml(rx.status || 'issued')})</td>
          </tr>
        `).join('');

    const labRows = labOrders.length === 0
      ? '<tr><td colspan="3" class="empty">No lab orders recorded.</td></tr>'
      : labOrders.slice(0, 10).map((lo: any) => `
          <tr>
            <td class="bold">${escapeHtml(lo.work_type || lo.item_name || 'Lab Case')}</td>
            <td>${escapeHtml(lo.lab_name || '—')} ${lo.shade ? `(Shade: ${escapeHtml(lo.shade)})` : ''}</td>
            <td class="upper bold">${escapeHtml(lo.status || 'pending')}</td>
          </tr>
        `).join('');

    const consentRows = consents.length === 0
      ? '<tr><td colspan="3" class="empty">No informed consents recorded.</td></tr>'
      : consents.slice(0, 10).map((c: any) => `
          <tr>
            <td class="bold">${escapeHtml(c.title || c.procedure_name || 'Informed Consent')}</td>
            <td class="mono">${escapeHtml(String(c.signed_at || c.created_at || '').split('T')[0])}</td>
            <td class="upper bold">${escapeHtml(c.status || (c.signed_at ? 'signed' : 'pending'))}</td>
          </tr>
        `).join('');

    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Clinical Patient File - ${escapeHtml(patient.full_name)}</title>
          <style>
            @page { size: A4; margin: 12mm; }
            * { box-sizing: border-box; }
            body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 11px; line-height: 1.4; background: #fff; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; }
            .clinic-name { font-size: 18px; font-weight: 800; text-transform: uppercase; margin: 0; }
            .clinic-sub { color: #475569; font-size: 10.5px; margin-top: 2px; }
            .doc-badge { font-size: 11px; font-weight: 800; color: #0e7490; text-transform: uppercase; letter-spacing: 0.06em; }
            .mono { font-family: monospace; }
            .bold { font-weight: 700; }
            .upper { text-transform: uppercase; }
            .right { text-align: right; }
            .demo-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; margin-bottom: 10px; }
            .demo-label { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
            .demo-val { font-size: 11px; font-weight: 700; margin-top: 1px; }
            .alert-box { border: 1.5px solid #e11d48; background: #fff1f2; color: #881337; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; }
            .alert-ok { border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 6px; padding: 7px 10px; margin-bottom: 12px; }
            h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #1e293b; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin: 12px 0 6px; page-break-after: avoid; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
            th, td { border: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; vertical-align: top; }
            th { background: #f1f5f9; font-size: 9.5px; text-transform: uppercase; color: #475569; }
            tr { break-inside: avoid; }
            .empty { text-align: center; color: #64748b; padding: 8px; font-style: italic; }
            .fin-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 10px 0 14px; break-inside: avoid; }
            .fin-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
            .sign-row { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 22px; padding-top: 12px; border-top: 1px solid #cbd5e1; break-inside: avoid; }
            .sign-line { border-bottom: 1px solid #475569; width: 190px; height: 28px; margin-bottom: 4px; }
            .stamp-box { border: 1px dashed #94a3b8; width: 160px; height: 48px; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-size: 9.5px; color: #64748b; text-transform: uppercase; }
            .footer { margin-top: 14px; padding-top: 8px; border-top: 1px dashed #cbd5e1; text-align: center; font-size: 10px; color: #64748b; font-weight: 600; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="clinic-name">${escapeHtml(clinicName)}</h1>
              <div class="clinic-sub">${escapeHtml(store?.location || 'Dental & Clinical Care Center')}</div>
              <div class="clinic-sub">Tel: ${escapeHtml(store?.phone || '—')}</div>
            </div>
            <div class="right">
              <div class="doc-badge">CLINICAL PATIENT FILE</div>
              <div class="mono bold" style="font-size:12px;margin-top:2px;">${escapeHtml(patient.patient_code || 'PT-RECORD')}</div>
              <div class="clinic-sub">Printed: ${escapeHtml(printTimestamp)}</div>
            </div>
          </div>

          <div class="demo-grid">
            <div><div class="demo-label">Patient Full Name</div><div class="demo-val">${escapeHtml(patient.full_name)}</div></div>
            <div><div class="demo-label">Patient ID</div><div class="demo-val mono">${escapeHtml(patient.patient_code || '—')}</div></div>
            <div><div class="demo-label">Age / Gender</div><div class="demo-val">${escapeHtml(patient.age != null ? `${patient.age} yrs` : '—')} · ${escapeHtml(patient.gender || '—')}</div></div>
            <div><div class="demo-label">Blood Group</div><div class="demo-val">${escapeHtml(patient.blood_group || '—')}</div></div>
            <div><div class="demo-label">Phone</div><div class="demo-val">${escapeHtml(patient.phone || '—')}</div></div>
            <div><div class="demo-label">Email</div><div class="demo-val">${escapeHtml(patient.email || '—')}</div></div>
            <div><div class="demo-label">Registration Date</div><div class="demo-val mono">${escapeHtml(regDate)}</div></div>
            <div><div class="demo-label">Next Recall Date</div><div class="demo-val mono">${escapeHtml(effectiveRecall || 'Not Scheduled')}</div></div>
            <div style="grid-column: span 4;"><div class="demo-label">Address</div><div class="demo-val">${escapeHtml(patient.address || '—')}</div></div>
          </div>

          ${
            patient.allergies || patient.medical_history || patient.dental_history
              ? `<div class="alert-box">
                  ${patient.allergies ? `<div><strong>ALLERGY ALERT:</strong> ${escapeHtml(patient.allergies)}</div>` : ''}
                  ${patient.medical_history ? `<div><strong>Medical History:</strong> ${escapeHtml(patient.medical_history)}</div>` : ''}
                  ${patient.dental_history ? `<div><strong>Dental History:</strong> ${escapeHtml(patient.dental_history)}</div>` : ''}
                </div>`
              : `<div class="alert-ok"><strong>Medical / Allergy Alert:</strong> No known allergies or systemic alerts recorded.</div>`
          }

          <h3>Dental Chart &amp; Tooth History Notes</h3>
          <table>
            <thead><tr><th>Tooth</th><th>Condition / Status</th><th>Surface</th><th>Clinical Notes</th></tr></thead>
            <tbody>${teethRows}</tbody>
          </table>

          <h3>Active Treatment Plans</h3>
          <table>
            <thead><tr><th>Plan Title</th><th>Phase / Status</th><th class="right">Estimated Cost</th><th>Notes</th></tr></thead>
            <tbody>${planRows}</tbody>
          </table>

          <h3>Appointments History</h3>
          <table>
            <thead><tr><th>Date &amp; Time</th><th>Clinician / Chair</th><th>Reason / Visit</th><th>Status</th></tr></thead>
            <tbody>${apptRows}</tbody>
          </table>

          <h3>Procedures &amp; Clinical Billing History</h3>
          <table>
            <thead><tr><th>Date</th><th>Invoice #</th><th>Procedures / Diagnosis</th><th>Status</th><th class="right">Total</th><th class="right">Due</th></tr></thead>
            <tbody>${procRows}</tbody>
          </table>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <h3>Prescriptions</h3>
              <table>
                <thead><tr><th>Date</th><th>Ref</th><th>Details</th></tr></thead>
                <tbody>${rxRows}</tbody>
              </table>
            </div>
            <div>
              <h3>Lab Orders</h3>
              <table>
                <thead><tr><th>Work</th><th>Lab / Shade</th><th>Status</th></tr></thead>
                <tbody>${labRows}</tbody>
              </table>
            </div>
          </div>

          <h3>Informed Consents</h3>
          <table>
            <thead><tr><th>Consent Title</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>${consentRows}</tbody>
          </table>

          <h3>Financial Summary</h3>
          <div class="fin-grid">
            <div class="fin-card"><div class="demo-label">Total Invoiced</div><div class="demo-val" style="font-size:14px;">${escapeHtml(formatCurrency(totalInvoiced))}</div></div>
            <div class="fin-card"><div class="demo-label">Total Paid</div><div class="demo-val" style="font-size:14px;color:#059669;">${escapeHtml(formatCurrency(totalPaid))}</div></div>
            <div class="fin-card"><div class="demo-label">Remaining Due</div><div class="demo-val" style="font-size:14px;color:${totalRemaining > 0 ? '#e11d48' : '#0f172a'};">${escapeHtml(formatCurrency(totalRemaining))}</div></div>
          </div>

          <div class="sign-row">
            <div>
              <div class="sign-line"></div>
              <div class="demo-label">Attending Doctor / Clinician Signature</div>
            </div>
            <div class="stamp-box">Clinic Official Stamp</div>
          </div>

          <div class="footer">Powered by Maaldhis</div>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 250);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white text-black rounded-2xl max-w-4xl w-full p-8 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto print:p-0 print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        <ClinicHeader
          store={store}
          docTitle="CLINICAL PATIENT FILE"
          docNumber={patient.patient_code || undefined}
          docDate={`Printed: ${printTimestamp}`}
        />

        {/* Demographics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-gray-50 p-4 rounded-xl border border-gray-200">
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Patient Name</span>
            <strong className="text-gray-900">{patient.full_name}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Patient Code</span>
            <strong className="font-mono text-gray-900">{patient.patient_code || '—'}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Age / Gender</span>
            <strong className="text-gray-900">{patient.age != null ? `${patient.age} yrs` : '—'} · {patient.gender || '—'}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Blood Group</span>
            <strong className="text-gray-900">{patient.blood_group || '—'}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Phone</span>
            <strong className="text-gray-900">{patient.phone || '—'}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Email</span>
            <strong className="text-gray-900">{patient.email || '—'}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Registered</span>
            <strong className="font-mono text-gray-900">{regDate}</strong>
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Next Recall</span>
            <strong className="font-mono text-cyan-700">{effectiveRecall || 'Not Scheduled'}</strong>
          </div>
          <div className="col-span-2 sm:col-span-4">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Address</span>
            <span className="text-gray-800">{patient.address || '—'}</span>
          </div>
        </div>

        <AllergyBanner patient={patient} />

        {/* Dental Chart / Tooth History */}
        <div className="space-y-1.5">
          <h4 className="text-xs font-black uppercase tracking-wider text-gray-700 border-b border-gray-300 pb-1">
            Dental Chart &amp; Tooth History Notes ({notedTeeth.length})
          </h4>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-gray-100 border-b border-gray-300 text-[10px] uppercase text-gray-600">
                <th className="py-1.5 px-2">Tooth</th>
                <th className="py-1.5 px-2">Condition</th>
                <th className="py-1.5 px-2">Surface</th>
                <th className="py-1.5 px-2">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {notedTeeth.length === 0 ? (
                <tr><td colSpan={4} className="py-3 text-center text-gray-500">No abnormal tooth findings recorded.</td></tr>
              ) : (
                notedTeeth.map((t, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 px-2 font-mono font-bold">Tooth #{t.tooth_number}</td>
                    <td className="py-1.5 px-2 font-semibold">{t.condition || '—'}</td>
                    <td className="py-1.5 px-2">{t.surface || '—'}</td>
                    <td className="py-1.5 px-2 text-gray-700">{t.notes || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Treatment Plans */}
        <div className="space-y-1.5">
          <h4 className="text-xs font-black uppercase tracking-wider text-gray-700 border-b border-gray-300 pb-1">
            Treatment Plans ({treatmentPlans.length})
          </h4>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-gray-100 border-b border-gray-300 text-[10px] uppercase text-gray-600">
                <th className="py-1.5 px-2">Plan</th>
                <th className="py-1.5 px-2">Phase / Status</th>
                <th className="py-1.5 px-2 text-right">Est. Cost</th>
                <th className="py-1.5 px-2">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {treatmentPlans.length === 0 ? (
                <tr><td colSpan={4} className="py-3 text-center text-gray-500">No treatment plans recorded.</td></tr>
              ) : (
                treatmentPlans.map((p: any, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 px-2 font-bold">{p.title || p.name || 'Treatment Plan'}</td>
                    <td className="py-1.5 px-2 capitalize">{p.phase || p.status || 'Active'}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{formatCurrency(Number(p.estimated_cost || p.total_cost || 0))}</td>
                    <td className="py-1.5 px-2 text-gray-700">{p.notes || p.description || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Appointments & Procedures */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-gray-700 border-b border-gray-300 pb-1">
              Appointments ({appointments.length})
            </h4>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-100 border-b border-gray-300 text-[10px] uppercase text-gray-600">
                  <th className="py-1.5 px-2">Date</th>
                  <th className="py-1.5 px-2">Reason</th>
                  <th className="py-1.5 px-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {appointments.length === 0 ? (
                  <tr><td colSpan={3} className="py-3 text-center text-gray-500">No appointments recorded.</td></tr>
                ) : (
                  appointments.slice(0, 8).map((a: any, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 px-2 font-mono">{String(a.appointment_date || a.scheduled_at || '').replace('T', ' ').substring(0, 16)}</td>
                      <td className="py-1.5 px-2">{a.reason || a.notes || 'Visit'}</td>
                      <td className="py-1.5 px-2 uppercase font-bold text-[10px]">{a.status || 'scheduled'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="space-y-1.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-gray-700 border-b border-gray-300 pb-1">
              Procedures &amp; Invoices ({treatments.length})
            </h4>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-100 border-b border-gray-300 text-[10px] uppercase text-gray-600">
                  <th className="py-1.5 px-2">Invoice #</th>
                  <th className="py-1.5 px-2">Status</th>
                  <th className="py-1.5 px-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {treatments.length === 0 ? (
                  <tr><td colSpan={3} className="py-3 text-center text-gray-500">No procedures recorded.</td></tr>
                ) : (
                  treatments.slice(0, 8).map((tr, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 px-2 font-mono font-bold">{tr.invoice_no || '—'}</td>
                      <td className="py-1.5 px-2 uppercase text-[10px]">{tr.status || 'completed'}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold">{formatCurrency(Number(tr.total || 0))}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Rx, Lab, Consents Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Prescriptions</span>
            <strong className="text-sm text-gray-900">{prescriptions.length} recorded</strong>
          </div>
          <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Lab Orders</span>
            <strong className="text-sm text-gray-900">{labOrders.length} recorded</strong>
          </div>
          <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Informed Consents</span>
            <strong className="text-sm text-gray-900">{consents.length} recorded</strong>
          </div>
        </div>

        {/* Financial Summary */}
        <div className="grid grid-cols-3 gap-3 text-xs border-t-2 border-gray-900 pt-3">
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Total Invoiced</span>
            <strong className="text-base text-gray-900">{formatCurrency(totalInvoiced)}</strong>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Total Paid</span>
            <strong className="text-base text-emerald-700">{formatCurrency(totalPaid)}</strong>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Remaining Due</span>
            <strong className={`text-base ${totalRemaining > 0 ? 'text-rose-600' : 'text-gray-900'}`}>{formatCurrency(totalRemaining)}</strong>
          </div>
        </div>

        <ClinicFooter store={store} showPatientSign={false} />

        <div className="flex justify-end gap-3 pt-4 border-t print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-xs font-bold hover:bg-gray-200 flex items-center gap-1"
          >
            <X size={14} /> Close
          </button>
          <button
            type="button"
            onClick={handlePrintA4}
            className="px-5 py-2 rounded-lg bg-cyan-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-cyan-700 shadow-sm"
          >
            <Printer size={14} /> Print Patient File
          </button>
        </div>
      </div>
    </div>
  );
};

