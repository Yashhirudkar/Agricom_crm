export const QUANTITY_PRECISION_DECIMALS = 3;
export const MILLI_SCALE = 1000;

/**
 * Converts a numeric or string MT quantity into integer thousandths (1 MT = 1000 units / 1 kg)
 * without binary floating-point rounding drift.
 */
export function toMilliUnits(
  value: number | string | null | undefined,
): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return toMilliUnits(value.toFixed(6));
  }

  const raw = String(value).trim();
  if (!raw) return 0;

  const match = raw.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.round(parsed * MILLI_SCALE);
  }
  if (match[1] === '-') return 0;

  const whole = Number(match[2]);
  const frac = (match[3] || '').padEnd(4, '0');
  const millis = whole * MILLI_SCALE + Number(frac.slice(0, 3));
  const roundDigit = Number(frac[3] || '0');
  return roundDigit >= 5 ? millis + 1 : millis;
}

/**
 * Converts integer thousandths back to a numeric MT value (exact to 3 decimals).
 */
export function fromMilliUnits(millis: number): number {
  return Math.trunc(millis) / MILLI_SCALE;
}

/**
 * Formats an MT quantity to 2 decimals when the 3rd decimal is zero, or 3 decimals otherwise.
 */
export function formatQuantityMt(
  value: number | string | null | undefined,
): string {
  const millis = toMilliUnits(value);
  const whole = Math.floor(millis / MILLI_SCALE);
  const frac3 = String(millis % MILLI_SCALE).padStart(3, '0');
  const frac = frac3.endsWith('0') ? frac3.slice(0, 2) : frac3;
  return `${whole}.${frac}`;
}

/**
 * Rounds down a positive MT quantity to 3 decimals without floating-point drift.
 */
export function roundDownToThreeDecimals(
  value: number | string | null | undefined,
): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(Math.round(num * 1000000) / 1000) / MILLI_SCALE;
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
 * Distributes totalProductQty evenly across shipmentCount using 3-decimal precision.
 * Base shipments 1..N-1 receive floor(totalQty / shipmentCount, 3), and the final
 * shipment receives totalQty - sum(previous) so SUM(shipments) == totalProductQty.
 */
export function distributeEqualQuantities(
  totalProductQty: number | string,
  numShipments: number | string,
): number[] {
  const count = Math.max(1, parseInt(String(numShipments), 10) || 1);
  const totalMillis = toMilliUnits(totalProductQty);

  if (totalMillis <= 0) {
    return Array.from({ length: count }, () => 0);
  }

  const baseMillis = Math.floor(totalMillis / count);
  const quantities: number[] = [];
  let sumPreviousMillis = 0;

  for (let i = 0; i < count - 1; i++) {
    quantities.push(fromMilliUnits(baseMillis));
    sumPreviousMillis += baseMillis;
  }

  const lastMillis = Math.max(0, totalMillis - sumPreviousMillis);
  quantities.push(fromMilliUnits(lastMillis));
  return quantities;
}

/**
 * Centralized 3-decimal utility to distribute a total product quantity across shipments.
 *
 * - Non-Rail modes: computes shipment count from Qty Per Count (or options.numShipments)
 *   without enforcing an exact-multiple requirement, rounds down base shipments to 3 decimals,
 *   and assigns the remaining quantity to the last shipment so SUM == totalProductQty.
 * - Rail Freight / Wagon (allowRemainder: true): keeps full chunks of Qty Per Count
 *   followed by the positive remainder at 3-decimal precision.
 */
export function distributeShipmentQuantities(
  totalProductQty: number | string,
  qtyPerCount?: number | string | null,
  options: DistributeShipmentOptions = {},
): number[] {
  const totalMillis = toMilliUnits(totalProductQty);
  const perCountMillis = toMilliUnits(qtyPerCount);

  if (totalMillis === 0) {
    return [];
  }

  if (perCountMillis === 0) {
    if (
      options.numShipments != null &&
      parseInt(String(options.numShipments), 10) >= 1
    ) {
      return distributeEqualQuantities(
        fromMilliUnits(totalMillis),
        options.numShipments,
      );
    }
    return [];
  }

  if (!options.allowRemainder) {
    const count = Math.max(1, Math.round(totalMillis / perCountMillis));
    return distributeEqualQuantities(fromMilliUnits(totalMillis), count);
  }

  const fullCount = Math.floor(totalMillis / perCountMillis);
  const quantities = Array.from({ length: fullCount }, () =>
    fromMilliUnits(perCountMillis),
  );
  const sumPreviousMillis = fullCount * perCountMillis;
  const remainderMillis = totalMillis - sumPreviousMillis;
  if (remainderMillis > 0) {
    quantities.push(fromMilliUnits(remainderMillis));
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
 * 3-decimal shipment schedule (excluding preceding allocated quantities and capping at
 * maxAllowedForThisPc).
 *
 * Examples (76 MT across 3 shipments -> [25.333, 25.333, 25.334]):
 * - First PC: [25.333, 50.666, 76]
 * - Second PC after PC1 = 25.333: [25.333, 50.667]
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

  const totalMillis = toMilliUnits(salesContractQty ?? 0);
  const perCountMillis = toMilliUnits(qtyPerCount ?? 0);

  const activeShipmentMillis = (salesShipments || [])
    .filter((s) => s && s.status !== 'Cancelled')
    .map((s) => toMilliUnits(s.quantity ?? 0))
    .filter((m) => m > 0);

  const shipmentSumMillis = activeShipmentMillis.reduce((sum, m) => sum + m, 0);
  let shipmentMillisList: number[] = [];

  if (
    activeShipmentMillis.length > 0 &&
    (totalMillis <= 0 || shipmentSumMillis === totalMillis)
  ) {
    shipmentMillisList = activeShipmentMillis;
  } else if (totalMillis > 0 && perCountMillis > 0) {
    shipmentMillisList = distributeShipmentQuantities(
      fromMilliUnits(totalMillis),
      fromMilliUnits(perCountMillis),
      {
        allowRemainder: Boolean(allowRemainder),
        numShipments:
          activeShipmentMillis.length > 0
            ? activeShipmentMillis.length
            : undefined,
      },
    )
      .map((q) => toMilliUnits(q))
      .filter((m) => m > 0);
  } else if (activeShipmentMillis.length > 0) {
    shipmentMillisList = activeShipmentMillis;
  }

  if (shipmentMillisList.length === 0) {
    return [];
  }

  const hasExplicitMax =
    maxAllowedForThisPc !== undefined && maxAllowedForThisPc !== null;
  const maxMillis = hasExplicitMax
    ? Math.max(0, toMilliUnits(maxAllowedForThisPc))
    : null;
  if (maxMillis !== null && maxMillis === 0) {
    return [];
  }

  let toConsumeMillis = Math.max(0, toMilliUnits(precedingAllocated ?? 0));
  const remainingMillisList: number[] = [];

  for (const shipMillis of shipmentMillisList) {
    if (toConsumeMillis >= shipMillis) {
      toConsumeMillis -= shipMillis;
    } else if (toConsumeMillis > 0) {
      remainingMillisList.push(shipMillis - toConsumeMillis);
      toConsumeMillis = 0;
    } else {
      remainingMillisList.push(shipMillis);
    }
  }

  const allowedMillis: number[] = [];
  let cumulativeMillis = 0;

  for (const shipMillis of remainingMillisList) {
    cumulativeMillis += shipMillis;
    if (maxMillis !== null && cumulativeMillis > maxMillis) {
      break;
    }
    if (!allowedMillis.includes(cumulativeMillis)) {
      allowedMillis.push(cumulativeMillis);
    }
  }

  return allowedMillis.map((m) => fromMilliUnits(m));
}
