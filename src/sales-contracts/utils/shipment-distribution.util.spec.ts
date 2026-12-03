/// <reference types="jest" />

import {
  MILLI_SCALE,
  QUANTITY_PRECISION_DECIMALS,
  distributeEqualQuantities,
  distributeShipmentQuantities,
  formatQuantityMt,
  fromMilliUnits,
  getAllowedPurchaseQuantities,
  isDivisible,
  roundDownToThreeDecimals,
  toMilliUnits,
} from './shipment-distribution.util';

describe('shipment-distribution.util (3-decimal consistent precision)', () => {
  it('uses shared 3-decimal milli-unit arithmetic without float drift', () => {
    expect(QUANTITY_PRECISION_DECIMALS).toBe(3);
    expect(MILLI_SCALE).toBe(1000);
    expect(toMilliUnits(25.333)).toBe(25333);
    expect(toMilliUnits('25.334')).toBe(25334);
    expect(
      fromMilliUnits(
        toMilliUnits(25.333) + toMilliUnits(25.333) + toMilliUnits(25.334),
      ),
    ).toBe(76);
    expect(roundDownToThreeDecimals(76 / 3)).toBe(25.333);
    expect(formatQuantityMt(25.333)).toBe('25.333');
    expect(formatQuantityMt(76)).toBe('76.00');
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
    it('assigns roundDown(exactQty, 3) to shipments 1..N-1 and exact remainder to the last shipment', () => {
      expect(distributeEqualQuantities(76, 3)).toEqual([
        25.333, 25.333, 25.334,
      ]);
      expect(distributeEqualQuantities(75.999, 3)).toEqual([
        25.333, 25.333, 25.333,
      ]);
      expect(distributeEqualQuantities(100, 6)).toEqual([
        16.666, 16.666, 16.666, 16.666, 16.666, 16.67,
      ]);
      expect(distributeEqualQuantities(50, 4)).toEqual([
        12.5, 12.5, 12.5, 12.5,
      ]);
    });
  });

  describe('distributeShipmentQuantities', () => {
    it('distributes non-multiples across calculated shipments using 3-decimal remainder logic', () => {
      expect(distributeShipmentQuantities(76, 25.33)).toEqual([
        25.333, 25.333, 25.334,
      ]);
      expect(distributeShipmentQuantities(76, 25.333)).toEqual([
        25.333, 25.333, 25.334,
      ]);
      expect(distributeShipmentQuantities(75.999, 25.333)).toEqual([
        25.333, 25.333, 25.333,
      ]);
      expect(distributeShipmentQuantities(76, 0, { numShipments: 3 })).toEqual([
        25.333, 25.333, 25.334,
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
        distributeShipmentQuantities(76, 25.333, { allowRemainder: true }),
      ).toEqual([25.333, 25.333, 25.333, 0.001]);
      expect(
        distributeShipmentQuantities(15, 22, { allowRemainder: true }),
      ).toEqual([15]);
    });
  });

  describe('getAllowedPurchaseQuantities', () => {
    it('computes cumulative balanced shipment totals for 76 MT / 3 shipments', () => {
      const shipments = [
        { quantity: 25.333, status: 'Pending' },
        { quantity: 25.333, status: 'Pending' },
        { quantity: 25.334, status: 'Pending' },
      ];

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.333,
          salesShipments: shipments,
        }),
      ).toEqual([25.333, 50.666, 76]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.333,
          salesShipments: shipments,
          precedingAllocated: 25.333,
          maxAllowedForThisPc: 50.667,
        }),
      ).toEqual([25.333, 50.667]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.333,
          salesShipments: shipments,
          precedingAllocated: 50.666,
          maxAllowedForThisPc: 25.334,
        }),
      ).toEqual([25.334]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 76,
          qtyPerCount: 25.333,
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
          qtyPerCount: 25.333,
          salesShipments: [
            { quantity: 25.333, status: 'Pending' },
            { quantity: 25.333, status: 'Pending' },
            { quantity: 25.333, status: 'Pending' },
          ],
        }),
      ).toEqual([25.333, 50.666, 76]);

      expect(
        getAllowedPurchaseQuantities({
          salesContractQty: 100,
          qtyPerCount: 16.666,
          salesShipments: [],
        }),
      ).toEqual([16.666, 33.332, 49.998, 66.664, 83.33, 100]);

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
