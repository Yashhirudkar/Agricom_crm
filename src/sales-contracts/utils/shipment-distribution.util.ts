export const QUANTITY_PRECISION_DECIMALS = 2;
export const CENTI_SCALE = 100;

/**
 * Converts a numeric or string MT quantity into integer hundredths (1 MT = 100 units)
 * without binary floating-point rounding drift.
 */
export function toCentiUnits(
  value: number | string | null | undefined,
): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return toCentiUnits(value.toFixed(6));
  }

  const raw = String(value).trim();
  if (!raw) return 0;

  const match = raw.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.round(parsed * CENTI_SCALE);
  }
  if (match[1] === '-') return 0;

  const whole = Number(match[2]);
  const frac = (match[3] || '').padEnd(3, '0');
  const cents = whole * CENTI_SCALE + Number(frac.slice(0, 2));
  const roundDigit = Number(frac[2] || '0');
  return roundDigit >= 5 ? cents + 1 : cents;
}

/**
 * Converts integer hundredths back to a numeric MT value (exact to 2 decimals).
 */
export function fromCentiUnits(cents: number): number {
  return Math.trunc(cents) / CENTI_SCALE;
}

/**
 * Rounds down a positive MT quantity to 2 decimals without floating-point drift.
 */
export function roundDownToTwoDecimals(
  value: number | string | null | undefined,
): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(Math.round(num * 1000000) / 10000) / CENTI_SCALE;
}

/**
 * Checks whether Product Qty is an exact multiple of Qty Per Count.
 * Handles floating point precision cleanly.
 *
 * @param totalProductQty
 * @param qtyPerCount
 * @returns boolean
 */
export function isDivisible(
  totalProductQty: number | string,
  qtyPerCount: number | string,
): boolean {
  const total = parseFloat(String(totalProductQty)) || 0;
  const perCount = parseFloat(String(qtyPerCount)) || 0;
  if (total <= 0 || perCount <= 0) return false;
  const quotient = Math.round((total / perCount) * 1000000) / 1000000;
  return (
    Number.isInteger(quotient) ||
    Math.abs(quotient - Math.round(quotient)) < 0.0001
  );
}

export interface DistributeShipmentOptions {
  allowRemainder?: boolean;
  numShipments?: number | string;
}

/**
 * Distributes totalProductQty evenly across shipmentCount using 2-decimal precision.
 * Base shipments 1..N-1 receive floor(totalQty / shipmentCount, 2), and the final
 * shipment receives totalQty - sum(previous) so SUM(shipments) == totalProductQty.
 */
export function distributeEqualQuantities(
  totalProductQty: number | string,
  numShipments: number | string,
): number[] {
  const count = Math.max(1, parseInt(String(numShipments), 10) || 1);
  const totalCents = toCentiUnits(totalProductQty);

  if (totalCents <= 0) {
    return Array.from({ length: count }, () => 0);
  }

  const baseCents = Math.floor(totalCents / count);
  const quantities: number[] = [];
  let sumPreviousCents = 0;

  for (let i = 0; i < count - 1; i++) {
    quantities.push(fromCentiUnits(baseCents));
    sumPreviousCents += baseCents;
  }

  const lastCents = Math.max(0, totalCents - sumPreviousCents);
  quantities.push(fromCentiUnits(lastCents));
  return quantities;
}

/**
 * Centralized 2-decimal utility to distribute a total product quantity across shipments.
 *
 * - Non-Rail modes: computes shipment count from Qty Per Count (or options.numShipments)
 *   without enforcing an exact-multiple requirement, rounds down base shipments to 2 decimals,
 *   and assigns the remaining quantity to the last shipment so SUM == totalProductQty.
 * - Rail Freight / Wagon (allowRemainder: true): keeps full chunks of Qty Per Count
 *   followed by the positive remainder at 2-decimal precision.
 */
export function distributeShipmentQuantities(
  totalProductQty: number | string,
  qtyPerCount?: number | string | null,
  options: DistributeShipmentOptions = {},
): number[] {
  const totalCents = toCentiUnits(totalProductQty);
  const perCountCents = toCentiUnits(qtyPerCount);

  if (totalCents === 0) {
    return [];
  }

  if (perCountCents === 0) {
    if (
      options.numShipments != null &&
      parseInt(String(options.numShipments), 10) >= 1
    ) {
      return distributeEqualQuantities(
        fromCentiUnits(totalCents),
        options.numShipments,
      );
    }
    return [];
  }

  if (!options.allowRemainder) {
    const count = Math.max(1, Math.round(totalCents / perCountCents));
    return distributeEqualQuantities(fromCentiUnits(totalCents), count);
  }

  const fullCount = Math.floor(totalCents / perCountCents);
  const quantities = Array.from({ length: fullCount }, () =>
    fromCentiUnits(perCountCents),
  );
  const sumPreviousCents = fullCount * perCountCents;
  const remainderCents = totalCents - sumPreviousCents;
  if (remainderCents > 0) {
    quantities.push(fromCentiUnits(remainderCents));
  }
  return quantities;
}

export interface AllowedPurchaseQuantitiesOptions {
  salesContractQty?: number | string | null;
  qtyPerCount?: number | string | null;
  salesShipments?: Array<{
    quantity?: number | string | null;
    status?: string | null;
  }> | null;
  precedingAllocated?: number | string | null;
  maxAllowedForThisPc?: number | string | null;
  allowRemainder?: boolean;
}

/**
 * Computes valid cumulative Purchase Contract quantities from the Sales Contract's
 * 2-decimal shipment schedule (excluding preceding allocated quantities and capping at
 * maxAllowedForThisPc).
 *
 * Examples (76 MT across 3 shipments -> [25.33, 25.33, 25.34]):
 * - First PC: [25.33, 50.66, 76]
 * - Second PC after PC1 = 25.33: [25.33, 50.67]
 */
export function getAllowedPurchaseQuantities(
  options: AllowedPurchaseQuantitiesOptions,
): number[] {
  const {
    salesContractQty = 0,
    qtyPerCount = 0,
    salesShipments = [],
    precedingAllocated = 0,
    maxAllowedForThisPc,
    allowRemainder = false,
  } = options || {};

  const totalCents = toCentiUnits(salesContractQty ?? 0);
  const perCountCents = toCentiUnits(qtyPerCount ?? 0);

  const activeShipmentCents = (salesShipments || [])
    .filter((s) => s && s.status !== 'Cancelled')
    .map((s) => toCentiUnits(s.quantity ?? 0))
    .filter((c) => c > 0);

  const shipmentSumCents = activeShipmentCents.reduce((sum, c) => sum + c, 0);
  let shipmentCentsList: number[] = [];

  if (
    activeShipmentCents.length > 0 &&
    (totalCents <= 0 || shipmentSumCents === totalCents)
  ) {
    shipmentCentsList = activeShipmentCents;
  } else if (totalCents > 0 && perCountCents > 0) {
    shipmentCentsList = distributeShipmentQuantities(
      fromCentiUnits(totalCents),
      fromCentiUnits(perCountCents),
      {
        allowRemainder: Boolean(allowRemainder),
        numShipments:
          activeShipmentCents.length > 0
            ? activeShipmentCents.length
            : undefined,
      },
    )
      .map((q) => toCentiUnits(q))
      .filter((c) => c > 0);
  } else if (activeShipmentCents.length > 0) {
    shipmentCentsList = activeShipmentCents;
  }

  if (shipmentCentsList.length === 0) {
    return [];
  }

  const hasExplicitMax =
    maxAllowedForThisPc !== undefined && maxAllowedForThisPc !== null;
  const maxCents = hasExplicitMax
    ? Math.max(0, toCentiUnits(maxAllowedForThisPc))
    : null;
  if (maxCents !== null && maxCents === 0) {
    return [];
  }

  let toConsumeCents = Math.max(0, toCentiUnits(precedingAllocated ?? 0));
  const remainingCentsList: number[] = [];

  for (const shipCents of shipmentCentsList) {
    if (toConsumeCents >= shipCents) {
      toConsumeCents -= shipCents;
    } else if (toConsumeCents > 0) {
      remainingCentsList.push(shipCents - toConsumeCents);
      toConsumeCents = 0;
    } else {
      remainingCentsList.push(shipCents);
    }
  }

  const allowedCents: number[] = [];
  let cumulativeCents = 0;

  for (const shipCents of remainingCentsList) {
    cumulativeCents += shipCents;
    if (maxCents !== null && cumulativeCents > maxCents) {
      break;
    }
    if (!allowedCents.includes(cumulativeCents)) {
      allowedCents.push(cumulativeCents);
    }
  }

  return allowedCents.map((c) => fromCentiUnits(c));
}
