import test from "node:test";
import assert from "node:assert/strict";
import {
  findEarliestFeasibleBatch,
  planExpiryAwareBatch,
  scoreTransferMatch,
} from "../services/expiryRedistribution.js";

test("caps a near-expiry transfer to receiver demand and reports avoided waste", () => {
  const plan = planExpiryAwareBatch({
    batch: {
      quantity: 265,
      projected_waste: 88,
      days_to_expiry: 12,
    },
    donorSurplus: 32,
    destinationNeed: 143,
    receiverDailyDemand: 10,
  });

  assert.deepEqual(plan, {
    quantity: 120,
    projected_waste_avoided: 88,
  });
});

test("does not propose expired batches or batches the receiver cannot consume", () => {
  const base = {
    donorSurplus: 100,
    destinationNeed: 50,
    receiverDailyDemand: 0,
  };

  assert.equal(
    planExpiryAwareBatch({
      ...base,
      batch: { quantity: 100, projected_waste: 50, days_to_expiry: 0 },
    }),
    null
  );
  assert.deepEqual(
    planExpiryAwareBatch({
      ...base,
      receiverDailyDemand: 1,
      batch: { quantity: 100, projected_waste: 50, days_to_expiry: 10 },
    }),
    { quantity: 10, projected_waste_avoided: 10 }
  );
});

test("selects the earliest-expiring batch that can be safely transferred", () => {
  const selected = findEarliestFeasibleBatch({
    batches: [
      {
        batch_no: "LATER",
        expiry_date: "2027-03-01",
        quantity: 100,
        projected_waste: 0,
        days_to_expiry: 90,
      },
      {
        batch_no: "SOONER",
        expiry_date: "2027-01-01",
        quantity: 100,
        projected_waste: 0,
        days_to_expiry: 30,
      },
    ],
    donorSurplus: 100,
    destinationNeed: 100,
    receiverDailyDemand: 10,
  });

  assert.equal(selected.batch.batch_no, "SOONER");
});

test("prioritizes urgency, expiry fit, and proximity in the match score", () => {
  const urgentNearExpiry = scoreTransferMatch({
    shortageRiskPct: 90,
    distanceKm: 20,
    quantity: 100,
    projectedWasteAvoided: 80,
  });
  const lowRiskFar = scoreTransferMatch({
    shortageRiskPct: 5,
    distanceKm: 200,
    quantity: 100,
    projectedWasteAvoided: 0,
  });

  assert.ok(urgentNearExpiry > lowRiskFar);
});
