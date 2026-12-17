import test from "node:test";
import assert from "node:assert/strict";
import { calculateStockoutRisk, toUiLevel } from "../services/risk.js";

test("uses strict lead-time risk boundaries matching the AI service", () => {
  const calculateForDays = (days) =>
    calculateStockoutRisk({
      currentStock: days,
      avgDailyConsumption: 1,
      leadTimeDays: 5,
    }).risk_level;

  assert.equal(calculateForDays(4.99), "CRITICAL");
  assert.equal(calculateForDays(5), "HIGH");
  assert.equal(calculateForDays(9.99), "HIGH");
  assert.equal(calculateForDays(10), "WARNING");
  assert.equal(calculateForDays(15), "LOW");
});

test("zero demand is low risk and maps detailed levels for legacy UI", () => {
  assert.deepEqual(
    calculateStockoutRisk({
      currentStock: 0,
      avgDailyConsumption: 0,
      leadTimeDays: 5,
    }),
    {
      days_remaining: null,
      risk_level: "LOW",
      shortage_risk_pct: 0,
    }
  );
  assert.equal(toUiLevel("HIGH"), "WARNING");
  assert.equal(toUiLevel("CRITICAL"), "CRITICAL");
  assert.equal(toUiLevel("LOW"), "LOW_RISK");
});
