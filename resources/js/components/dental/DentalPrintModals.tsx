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

