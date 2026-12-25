import crypto from "crypto";

export function log(level, message, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta,
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function requestLogger(recordLatency) {
  return (req, res, next) => {
    const requestId = req.get("x-request-id") || crypto.randomUUID();
    const start = process.hrtime.bigint();
    req.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);

    res.on("finish", () => {
      const durationMs =
        Number(process.hrtime.bigint() - start) / 1_000_000;
      const rounded = Number(durationMs.toFixed(1));
      const route = req.route?.path
        ? `${req.baseUrl || ""}${req.route.path}`
        : req.path;

      if (typeof recordLatency === "function") {
        recordLatency(req.method, route, res.statusCode, rounded);
      }

      if (req.path === "/health" && res.statusCode < 400) return;
      log(res.statusCode >= 500 ? "error" : "info", "http_request", {
        request_id: requestId,
        method: req.method,
        path: route,
        status: res.statusCode,
        duration_ms: rounded,
      });
    });

    next();
  };
}
