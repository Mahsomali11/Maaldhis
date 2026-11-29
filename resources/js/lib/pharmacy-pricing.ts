export interface PackagingUnitTier {
  id?: string;
  unit_name: string;
  is_base_unit: boolean;
  multiplier_to_base: number;
  price: number;
  cost_price: number;
  barcode?: string;
  is_default_selling: boolean;
}

/**
 * Return the index of the largest packaging unit (highest multiplier_to_base).
 * Ties prefer a non-base unit, then the first occurrence.
 */
export function getLargestUnitIndex(units: PackagingUnitTier[]): number {
  if (!units || units.length === 0) return -1;

  let bestIdx = 0;
  let bestMult = Math.max(1, Number(units[0].multiplier_to_base) || 1);

  for (let i = 1; i < units.length; i++) {
    const mult = Math.max(1, Number(units[i].multiplier_to_base) || 1);
    if (mult > bestMult || (mult === bestMult && units[bestIdx].is_base_unit && !units[i].is_base_unit)) {
      bestIdx = i;
      bestMult = mult;
    }
  }

  return bestIdx;
}

/**
 * Derive cost_price and sell price for all smaller packaging tiers from the largest unit,
 * respecting any unit indices that the user manually overrode.
 */
export function deriveTierPricesFromLargest<T extends PackagingUnitTier>(
  units: T[],
  largestIdx: number,
  manualCostOverrides?: Set<number>,
  manualPriceOverrides?: Set<number>
): T[] {
  if (largestIdx < 0 || largestIdx >= units.length) return units;

  const largest = units[largestIdx];
  const largestMult = Math.max(1, Number(largest.multiplier_to_base) || 1);
  const largestCost = Math.max(0, Number(largest.cost_price) || 0);
  const largestSell = Math.max(0, Number(largest.price) || 0);

  const costPerBase = largestCost / largestMult;
  const sellPerBase = largestSell / largestMult;

  return units.map((u, idx) => {
    if (idx === largestIdx) return u;
    const mult = Math.max(1, Number(u.multiplier_to_base) || 1);
    const keepManualCost = manualCostOverrides?.has(idx) ?? false;
    const keepManualPrice = manualPriceOverrides?.has(idx) ?? false;

    return {
      ...u,
      cost_price: keepManualCost ? u.cost_price : Number((costPerBase * mult).toFixed(2)),
      price: keepManualPrice ? u.price : Number((sellPerBase * mult).toFixed(2)),
    };
  });
}

/**
 * Compute 4-decimal base-unit cost for batch tracking, preferring the exact
 * largest-unit ratio when the base unit cost was auto-derived.
 */
export function computeBaseCostPerUnit(
  units: PackagingUnitTier[],
  baseUnit: PackagingUnitTier | undefined,
  manualCostOverrides?: Set<number>
): number {
  const largestIdx = getLargestUnitIndex(units);
  const baseIdx = units.findIndex(u => u.is_base_unit);

  if (
    largestIdx >= 0 &&
    baseIdx >= 0 &&
    largestIdx !== baseIdx &&
    !(manualCostOverrides?.has(baseIdx) ?? false)
  ) {
    const largest = units[largestIdx];
    const largestCost = Math.max(0, Number(largest.cost_price) || 0);
    const largestMult = Math.max(1, Number(largest.multiplier_to_base) || 1);
    if (largestCost > 0) {
      return Number((largestCost / largestMult).toFixed(4));
    }
  }

  if (!baseUnit) return 0;
  return Number(
    ((Number(baseUnit.cost_price) || 0) / Math.max(1, Number(baseUnit.multiplier_to_base) || 1)).toFixed(4)
  );
}

