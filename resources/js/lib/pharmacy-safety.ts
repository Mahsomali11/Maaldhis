export interface AllergyWarning {
  severity: 'high';
  medicineName: string;
  allergyTerm: string;
  reason: string;
}

export interface InteractionWarning {
  severity: 'high' | 'moderate';
  drugA: string;
  drugB: string;
  reason: string;
}

export interface SafetyMedicineInput {
  brand_name?: string;
  medicine_name?: string;
  generic_name?: string | null;
}

const ALLERGY_CLASS_MAP: { trigger: string[]; keywords: string[]; label: string }[] = [
  {
    trigger: ['penicillin', 'amoxicillin', 'ampicillin', 'beta-lactam', 'betalactam'],
    keywords: ['amoxicillin', 'ampicillin', 'augmentin', 'co-amoxiclav', 'penicillin', 'cloxacillin', 'flucloxacillin', 'piperacillin', 'tazobactam'],
    label: 'Penicillin / Beta-lactam cross-sensitivity',
  },
  {
    trigger: ['sulfa', 'sulfonamide', 'sulfamethoxazole', 'bactrim', 'cotrimoxazole'],
    keywords: ['sulfamethoxazole', 'cotrimoxazole', 'co-trimoxazole', 'bactrim', 'septrin', 'sulfadiazine', 'sulfasalazine', 'furosemide'],
    label: 'Sulfonamide allergy cross-reactivity',
  },
  {
    trigger: ['nsaid', 'aspirin', 'ibuprofen', 'diclofenac', 'naproxen'],
    keywords: ['aspirin', 'acetylsalicylic', 'ibuprofen', 'diclofenac', 'naproxen', 'ketorolac', 'piroxicam', 'meloxicam', 'indomethacin', 'celecoxib', 'mefenamic'],
    label: 'NSAID / Salicylate sensitivity',
  },
  {
    trigger: ['cephalosporin', 'ceftriaxone', 'cefixime', 'cephalexin'],
    keywords: ['ceftriaxone', 'cefixime', 'cephalexin', 'cefuroxime', 'cefotaxime', 'cefazolin', 'cefpodoxime'],
    label: 'Cephalosporin allergy',
  },
  {
    trigger: ['macrolide', 'azithromycin', 'erythromycin', 'clarithromycin'],
    keywords: ['azithromycin', 'erythromycin', 'clarithromycin'],
    label: 'Macrolide antibiotic allergy',
  },
  {
    trigger: ['fluoroquinolone', 'quinolone', 'ciprofloxacin', 'levofloxacin'],
    keywords: ['ciprofloxacin', 'levofloxacin', 'ofloxacin', 'moxifloxacin', 'norfloxacin'],
    label: 'Fluoroquinolone allergy',
  },
  {
    trigger: ['tetracycline', 'doxycycline'],
    keywords: ['doxycycline', 'tetracycline', 'minocycline'],
    label: 'Tetracycline allergy',
  },
  {
    trigger: ['paracetamol', 'acetaminophen'],
    keywords: ['paracetamol', 'acetaminophen', 'panadol', 'tylenol'],
    label: 'Acetaminophen / Paracetamol allergy',
  },
];

interface InteractionRule {
  groupA: string[];
  groupB: string[];
  severity: 'high' | 'moderate';
  reason: string;
}

const DRUG_INTERACTION_RULES: InteractionRule[] = [
  {
    groupA: ['warfarin', 'rivaroxaban', 'apixaban', 'clopidogrel', 'aspirin'],
    groupB: ['ibuprofen', 'diclofenac', 'naproxen', 'ketorolac', 'meloxicam', 'piroxicam', 'indomethacin', 'mefenamic'],
    severity: 'high',
    reason: 'Increased risk of gastrointestinal bleeding and hemorrhage (Anticoagulant/Antiplatelet + NSAID).',
  },
  {
    groupA: ['sildenafil', 'tadalafil', 'vardenafil'],
    groupB: ['nitroglycerin', 'isosorbide', 'glyceryl trinitrate'],
    severity: 'high',
    reason: 'Severe, potentially life-threatening hypotension (PDE5 inhibitor + Nitrate).',
  },
  {
    groupA: ['lisinopril', 'enalapril', 'ramipril', 'captopril', 'losartan', 'valsartan', 'telmisartan'],
    groupB: ['spironolactone', 'amiloride', 'potassium'],
    severity: 'high',
    reason: 'Risk of severe hyperkalemia (ACE inhibitor/ARB + Potassium-sparing agent).',
  },
  {
    groupA: ['lisinopril', 'enalapril', 'ramipril', 'losartan', 'valsartan'],
    groupB: ['ibuprofen', 'diclofenac', 'naproxen', 'ketorolac', 'meloxicam'],
    severity: 'moderate',
    reason: 'Reduced antihypertensive effect and increased risk of acute kidney injury (ACEi/ARB + NSAID).',
  },
  {
    groupA: ['ciprofloxacin', 'levofloxacin', 'azithromycin', 'erythromycin', 'clarithromycin'],
    groupB: ['amiodarone', 'ondansetron', 'fluconazole', 'haloperidol', 'amitriptyline'],
    severity: 'high',
    reason: 'Additive QT-interval prolongation and arrhythmia risk.',
  },
  {
    groupA: ['clarithromycin', 'erythromycin'],
    groupB: ['atorvastatin', 'simvastatin', 'lovastatin'],
    severity: 'high',
    reason: 'Increased statin toxicity and rhabdomyolysis risk (CYP3A4 inhibition).',
  },
  {
    groupA: ['ciprofloxacin', 'levofloxacin', 'doxycycline', 'tetracycline'],
    groupB: ['calcium', 'iron', 'ferrous', 'zinc', 'magnesium', 'antacid', 'sucralfate'],
    severity: 'moderate',
    reason: 'Chelation reduces oral antibiotic absorption; separate doses by at least 2-4 hours.',
  },
  {
    groupA: ['metronidazole', 'tinidazole'],
    groupB: ['warfarin'],
    severity: 'high',
    reason: 'Potentiation of warfarin effect and elevated INR / bleeding risk.',
  },
  {
    groupA: ['glibenclamide', 'glimepiride', 'gliclazide', 'insulin', 'metformin'],
    groupB: ['ciprofloxacin', 'cotrimoxazole', 'sulfamethoxazole', 'fluconazole'],
    severity: 'moderate',
    reason: 'Increased risk of hypoglycemia; monitor blood glucose closely.',
  },
  {
    groupA: ['tramadol', 'morphine', 'codeine'],
    groupB: ['diazepam', 'alprazolam', 'lorazepam', 'clonazepam'],
    severity: 'high',
    reason: 'Additive CNS and respiratory depression (Opioid + Benzodiazepine).',
  },
];

const NSAID_GROUP = ['ibuprofen', 'diclofenac', 'naproxen', 'ketorolac', 'meloxicam', 'piroxicam', 'indomethacin', 'celecoxib', 'mefenamic'];

function normalizeDrugText(med: SafetyMedicineInput): string {
  return `${med.brand_name || med.medicine_name || ''} ${med.generic_name || ''}`.toLowerCase().trim();
}

function displayDrugName(med: SafetyMedicineInput): string {
  const brand = med.brand_name || med.medicine_name || 'Medicine';
  return med.generic_name ? `${brand} (${med.generic_name})` : brand;
}

export function parseAllergiesList(allergies?: string | null): string[] {
  if (!allergies) return [];
  return allergies
    .split(/[,;\n|]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 2 && s.toLowerCase() !== 'none' && s.toLowerCase() !== 'nka' && s.toLowerCase() !== 'nkda');
}

export function checkAllergyConflicts(
  medicines: SafetyMedicineInput[],
  allergies?: string | null
): AllergyWarning[] {
  const allergyTerms = parseAllergiesList(allergies);
  if (allergyTerms.length === 0 || medicines.length === 0) return [];

  const warnings: AllergyWarning[] = [];
  const seen = new Set<string>();

  for (const med of medicines) {
    const medText = normalizeDrugText(med);
    const medLabel = displayDrugName(med);
    if (!medText) continue;

    for (const term of allergyTerms) {
      const lowerTerm = term.toLowerCase();

      // Direct name/generic match
      if (medText.includes(lowerTerm)) {
        const key = `${medLabel}::${lowerTerm}`;
        if (!seen.has(key)) {
          seen.add(key);
          warnings.push({
            severity: 'high',
            medicineName: medLabel,
            allergyTerm: term,
            reason: `Direct match with recorded patient allergy "${term}".`,
          });
        }
        continue;
      }

      // Class / cross-reactivity match
      for (const cls of ALLERGY_CLASS_MAP) {
        const termMatchesClass = cls.trigger.some(t => lowerTerm.includes(t) || t.includes(lowerTerm));
        const medMatchesClass = cls.keywords.some(k => medText.includes(k));
        if (termMatchesClass && medMatchesClass) {
          const key = `${medLabel}::${lowerTerm}`;
          if (!seen.has(key)) {
            seen.add(key);
            warnings.push({
              severity: 'high',
              medicineName: medLabel,
              allergyTerm: term,
              reason: `${cls.label} (patient allergic to "${term}").`,
            });
          }
          break;
        }
      }
    }
  }

  return warnings;
}

export function checkDrugInteractions(medicines: SafetyMedicineInput[]): InteractionWarning[] {
  if (medicines.length < 2) return [];

  const warnings: InteractionWarning[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < medicines.length; i++) {
    for (let j = i + 1; j < medicines.length; j++) {
      const medA = medicines[i];
      const medB = medicines[j];
      const textA = normalizeDrugText(medA);
      const textB = normalizeDrugText(medB);
      const nameA = displayDrugName(medA);
      const nameB = displayDrugName(medB);

      if (!textA || !textB) continue;

      // Duplicate generic ingredient check
      const genA = (medA.generic_name || '').trim().toLowerCase();
      const genB = (medB.generic_name || '').trim().toLowerCase();
      if (genA && genB && genA === genB) {
        const key = [nameA, nameB, 'dup'].sort().join('::');
        if (!seen.has(key)) {
          seen.add(key);
          warnings.push({
            severity: 'moderate',
            drugA: nameA,
            drugB: nameB,
            reason: `Duplicate active ingredient (${medA.generic_name}); verify cumulative dose.`,
          });
        }
      }

      // Duplicate NSAID class check
      const isNsaidA = NSAID_GROUP.some(k => textA.includes(k));
      const isNsaidB = NSAID_GROUP.some(k => textB.includes(k));
      if (isNsaidA && isNsaidB) {
        const key = [nameA, nameB, 'nsaid'].sort().join('::');
        if (!seen.has(key)) {
          seen.add(key);
          warnings.push({
            severity: 'moderate',
            drugA: nameA,
            drugB: nameB,
            reason: 'Concurrent use of two NSAIDs increases GI ulceration and renal toxicity risk.',
          });
        }
      }

      // Pairwise clinical interaction rules
      for (const rule of DRUG_INTERACTION_RULES) {
        const matchAB = rule.groupA.some(k => textA.includes(k)) && rule.groupB.some(k => textB.includes(k));
        const matchBA = rule.groupA.some(k => textB.includes(k)) && rule.groupB.some(k => textA.includes(k));
        if (matchAB || matchBA) {
          const key = [nameA, nameB, rule.reason].sort().join('::');
          if (!seen.has(key)) {
            seen.add(key);
            warnings.push({
              severity: rule.severity,
              drugA: nameA,
              drugB: nameB,
              reason: rule.reason,
            });
          }
        }
      }
    }
  }

  return warnings;
}

