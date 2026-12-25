import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import apiRoutes from "./routes/index.js";
import { pool } from "./models/db.js";
import { startIntegrationOutboxWorker } from "./services/integrationOutbox.js";
import { compressionMiddleware } from "./middleware/compression.js";
import {
  createRateLimiter,
  parseCookies,
  securityHeaders,
} from "./middleware/security.js";
import { log, requestLogger } from "./services/logger.js";
import { recordRequestMetric } from "./services/metrics.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const allowedOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.set("trust proxy", 1);

app.use(securityHeaders);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.length === 0) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("CORS origin not allowed"));
    },
    credentials: true,
  })
);
app.use(parseCookies);
app.use(express.json({ limit: "1mb" }));
app.use(compressionMiddleware);
app.use(requestLogger(recordRequestMetric));

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 180,
  message: { error: "Too many requests, please slow down and try again." },
});

app.use("/api", apiLimiter);

app.get("/", (req, res) => {
  res.json({ status: "ok", service: "health-resilience-backend" });
});

app.use("/api", apiRoutes);

app.use((err, req, res, _next) => {
  log("error", "unhandled_request_error", {
    request_id: req.requestId,
    method: req.method,
    path: req.path,
    error: err.message,
  });
  res.status(err.statusCode || 500).json({
    error:
      err.statusCode && err.statusCode < 500
        ? err.message
        : "Internal server error",
  });
});

export function createApp() {
  return app;
}

if (process.env.NODE_ENV !== "test") {
  const server = app.listen(PORT, () => {
    log("info", "backend_started", { port: PORT });
    startIntegrationOutboxWorker();
  });

  const shutdown = (signal) => {
    log("info", "shutdown_initiated", { signal });
    server.close(() => {
      pool.end().finally(() => {
        log("info", "shutdown_complete", { signal });
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
