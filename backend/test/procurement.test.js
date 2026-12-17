import test from "node:test";
import assert from "node:assert/strict";
import { calculateOrderQuantity } from "../services/procurement.js";

test("orders demand through lead time and review period plus safety stock", () => {
  assert.equal(
    calculateOrderQuantity({
      dailyDemand: 10,
      leadTimeDays: 5,
      reviewPeriodDays: 7,
      safetyStock: 20,
      currentStock: 50,
      incomingApproved: 10,
      redistributionCovered: 5,
    }),
    75
  );
});

test("rounds fractional orders up and can calculate no order is needed", () => {
  const shared = {
    dailyDemand: 2.2,
    leadTimeDays: 3,
    reviewPeriodDays: 7,
    safetyStock: 5,
    incomingApproved: 0,
    redistributionCovered: 0,
  };
  assert.equal(
    calculateOrderQuantity({ ...shared, currentStock: 27 }),
    0
  );
  assert.equal(
    calculateOrderQuantity({ ...shared, currentStock: 26 }),
    1
  );
});
