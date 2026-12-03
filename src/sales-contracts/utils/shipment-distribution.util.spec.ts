/// <reference types="jest" />

import {
  CENTI_SCALE,
  QUANTITY_PRECISION_DECIMALS,
  distributeEqualQuantities,
  distributeShipmentQuantities,
  fromCentiUnits,
  getAllowedPurchaseQuantities,
  isDivisible,
  roundDownToTwoDecimals,
  toCentiUnits,
} from './shipment-distribution.util';

describe('shipment-distribution.util (2-decimal consistent precision)', () => {
  it('uses shared 2-decimal centi-unit arithmetic without float drift', () => {
    expect(QUANTITY_PRECISION_DECIMALS).toBe(2);
    expect(CENTI_SCALE).toBe(100);
    expect(toCentiUnits(25.333)).toBe(2533);
    expect(toCentiUnits('25.34')).toBe(2534);
    expect(
      fromCentiUnits(
        toCentiUnits(25.33) + toCentiUnits(25.33) + toCentiUnits(25.34),
      ),
    ).toBe(76);
    expect(roundDownToTwoDecimals(76 / 3)).toBe(25.33);
  });

  describe('isDivisible', () => {
    it('returns true for exact multiples including decimals', () => {
      expect(isDivisible(88, 22)).toBe(true);
      expect(isDivisible(500, 100)).toBe(true);
      expect(isDivisible(64.5, 21.5)).toBe(true);
    });

    it('returns false when quantity is not an exact multiple', () => {
      expect(isDivisible(90, 22)).toBe(false);
      expect(isDivisible(415, 37)).toBe(false);
      expect(isDivisible(10, 22)).toBe(false);
    });
  });

  describe('distributeEqualQuantities', () => {
    it('assigns roundDown(exactQty, 2) to shipments 1..N-1 and exact remainder to the last shipment', () => {
      expect(distributeEqualQuantities(76, 3)).toEqual([25.33, 25.33, 25.34]);
      expect(distributeEqualQuantities(100, 6)).toEqual([
        16.66, 16.66, 16.66, 16.66, 16.66, 16.7,
      ]);
      expect(distributeEqualQuantities(50, 4)).toEqual([
        12.5, 12.5, 12.5, 12.5,
      ]);
    });
  });

  describe('distributeShipmentQuantities', () => {
    it('distributes non-multiples across calculated shipments using 2-decimal remainder logic', () => {
      expect(distributeShipmentQuantities(76, 25.33)).toEqual([
        25.33, 25.33, 25.34,
      ]);
      expect(distributeShipmentQuantities(76, 25.333)).toEqual([
        25.33, 25.33, 25.34,
      ]);
      expect(distributeShipmentQuantities(76, 0, { numShipments: 3 })).toEqual([
        25.33, 25.33, 25.34,
      ]);
      expect(distributeShipmentQuantities(90, 22)).toEqual([
        22.5, 22.5, 22.5, 22.5,
      ]);
      expect(distributeShipmentQuantities(88, 22)).toEqual([22, 22, 22, 22]);
    });

    it('distributes full chunks plus remainder when allowRemainder is true (Rail Freight / Wagon)', () => {
      expect(
        distributeShipmentQuantities(90, 22, { allowRemainder: true }),
      ).toEqual([22, 22, 22, 22, 2]);
      expect(
        distributeShipmentQuantities(500, 100, { allowRemainder: true }),
      ).toEqual([100, 100, 100, 100, 100]);
      expect(
        distributeShipmentQuantities(415, 37, { allowRemainder: true }),
      ).toEqual([37, 37, 37, 37, 37, 37, 37, 37, 37, 37, 37, 8]);
      expect(
        distributeShipmentQuantities(15, 22, { allowRemainder: true }),
      ).toEqual([15]);
    });
  });

  describe('getAllowedPurchaseQuantities', () => {
    it('computes cumulative balanced shipment totals for 76 MT / 3 shipments', () => {
      const shipments = [
        { quantity: 25.33, status: 'Pending' },
        { quantity: 25.33, status: 'Pending' },
        { quantity: 25.34, status: 'Pending' },
      ];

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.33,
          salesShipments: shipments,
        }),
      ).toEqual([25.33, 50.66, 76]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.33,
          salesShipments: shipments,
          precedingAllocated: 25.33,
          maxAllowedForThisPc: 50.67,
        }),
      ).toEqual([25.33, 50.67]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.33,
          salesShipments: shipments,
          precedingAllocated: 50.66,
          maxAllowedForThisPc: 25.34,
        }),
      ).toEqual([25.34]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.33,
          salesShipments: shipments,
          precedingAllocated: 76,
          maxAllowedForThisPc: 0,
        }),
      ).toEqual([]);
    });

    it('falls back to balanced distribution when shipment rows are absent or stale', () => {
      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.33,
          salesShipments: [
            { quantity: 25.33, status: 'Pending' },
            { quantity: 25.33, status: 'Pending' },
            { quantity: 25.33, status: 'Pending' },
          ],
        }),
      ).toEqual([25.33, 50.66, 76]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 100,
          qtyPerCount: 16.66,
          salesShipments: [],
        }),
      ).toEqual([16.66, 33.32, 49.98, 66.64, 83.3, 100]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 88,
          qtyPerCount: 22,
          salesShipments: [
            { quantity: 22, status: 'Pending' },
            { quantity: 22, status: 'Pending' },
            { quantity: 22, status: 'Pending' },
            { quantity: 22, status: 'Pending' },
          ],
        }),
      ).toEqual([22, 44, 66, 88]);
    });
  });
});
