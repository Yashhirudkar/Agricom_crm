export interface ConfirmedFreightAverage {
  amount: number;
  currency: string | null;
}

export function calculateConfirmedFreightAverages(
  shipments: Array<{
    id: number | string;
    businessTransactionId: number | string | null;
    freightCurrency?: string | null;
  }>,
  preferredQuotes: Array<{
    shipmentId: number | string;
    businessTransactionId?: number | string | null;
    totalAmount?: number | string | null;
    freightAmount?: number | string | null;
    currency?: string | null;
  }>,
): Map<number, ConfirmedFreightAverage> {
  const shipmentById = new Map(
    shipments.map((shipment) => [Number(shipment.id), shipment]),
  );
  const quoteByShipmentId = new Map<
    number,
    (typeof preferredQuotes)[number]
  >();
  for (const quote of preferredQuotes) {
    const shipmentId = Number(quote.shipmentId);
    if (Number.isSafeInteger(shipmentId) && !quoteByShipmentId.has(shipmentId)) {
      quoteByShipmentId.set(shipmentId, quote);
    }
  }
  const totals = new Map<
    number,
    { sum: number; count: number; currency: string | null }
  >();

  for (const [shipmentId, quote] of quoteByShipmentId) {
    const shipment = shipmentById.get(shipmentId);
    const businessTransactionId = Number(
      shipment?.businessTransactionId ?? quote.businessTransactionId,
    );
    if (!Number.isSafeInteger(businessTransactionId)) continue;

    const amount = Number(quote.freightAmount ?? quote.totalAmount);
    if (!Number.isFinite(amount)) continue;

    const total = totals.get(businessTransactionId) || {
      sum: 0,
      count: 0,
      currency: null,
    };
    total.sum += amount;
    total.count += 1;
    total.currency =
      total.currency ||
      quote.currency ||
      shipment?.freightCurrency ||
      null;
    totals.set(businessTransactionId, total);
  }

  return new Map(
    Array.from(totals, ([businessTransactionId, total]) => [
      businessTransactionId,
      { amount: total.sum / total.count, currency: total.currency },
    ]),
  );
}
