import test from "node:test";
import assert from "node:assert/strict";
import {
  getMetricsSnapshot,
  percentile,
  recordRequestMetric,
  resetMetrics,
} from "../services/metrics.js";

test("computes latency percentiles accurately for monitoring", () => {
  resetMetrics();
  assert.equal(percentile([], 95), 0);

  for (let i = 1; i <= 20; i += 1) {
    recordRequestMetric("GET", "/api/test", i === 20 ? 500 : 200, i * 10);
  }
  const snap = getMetricsSnapshot();
  assert.equal(snap.total_requests, 20);
  assert.equal(snap.error_5xx_count, 1);
  assert.equal(snap.latency_ms.p50, 100);
  assert.equal(snap.latency_ms.p95, 190);
  assert.equal(snap.latency_ms.p99, 200);
});
