const MAX_SAMPLES = 500;
const samples = [];
let totalRequests = 0;
let totalErrors = 0;

export function recordRequestMetric(method, route, statusCode, durationMs) {
  totalRequests += 1;
  if (statusCode >= 500) totalErrors += 1;

  samples.push({
    method,
    route,
    statusCode,
    durationMs,
  });
  if (samples.length > MAX_SAMPLES) {
    samples.shift();
  }
}

export function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Number(sorted[index].toFixed(1));
}

export function getMetricsSnapshot() {
  const durations = samples.map((s) => s.durationMs);
  return {
    total_requests: totalRequests,
    error_5xx_count: totalErrors,
    sample_count: samples.length,
    latency_ms: {
      p50: percentile(durations, 50),
      p95: percentile(durations, 95),
      p99: percentile(durations, 99),
    },
    uptime_seconds: Math.round(process.uptime()),
  };
}

export function resetMetrics() {
  samples.length = 0;
  totalRequests = 0;
  totalErrors = 0;
}
