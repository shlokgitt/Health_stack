import test from "node:test";
import assert from "node:assert/strict";
import { createCircuitBreaker } from "../services/circuitBreaker.js";

test("opens circuit after repeated failures and recovers after cooldown", async () => {
  let clock = 0;
  const breaker = createCircuitBreaker({
    failureThreshold: 2,
    cooldownMs: 1000,
    now: () => clock,
  });

  await assert.rejects(() => breaker.execute(async () => { throw new Error("down"); }));
  assert.equal(breaker.getState(), "closed");

  await assert.rejects(() => breaker.execute(async () => { throw new Error("down"); }));
  assert.equal(breaker.getState(), "open");

  await assert.rejects(
    () => breaker.execute(async () => "should not run"),
    (err) => err.code === "CIRCUIT_OPEN"
  );

  clock = 1000;
  assert.equal(breaker.getState(), "half_open");
  const result = await breaker.execute(async () => "recovered");
  assert.equal(result, "recovered");
  assert.equal(breaker.getState(), "closed");
});
