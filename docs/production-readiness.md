# Production Readiness Checklist (32 Items)

This document maps all 32 production-readiness items from the referenced checklist to what is implemented directly in code vs. what is configured at the hosting layer (Vercel, Render, Neon, Redis, OpenTelemetry).

## FAST (1–7)
1. **Caching (`Redis` / TTL cache):** In-memory LRU TTL cache implemented in `backend/services/cache.js` (wired to `/api/public/map` for 30s and forecast caching for 5 min in `backend/services/forecastClient.js`). Add a managed Redis URL (e.g. Upstash) when scaling beyond 1 Render instance.
2. **Debounce search:** `frontend/src/hooks/useDebounce.js` (250ms) wired into `InventoryView.jsx` and `ExpiryView.jsx`.
3. **Lazy-load images:** App uses lightweight inline SVGs and one tiny `/favicon.svg` (no bloated raster photos); route modules are lazy-loaded via `React.lazy` in `frontend/src/App.jsx`.
4. **WebP photos:** Not applicable today (no raster photos stored); convert any future uploaded images to WebP.
5. **Paginate API results:** `limit`, `offset`, `total`, and `has_more` implemented on `GET /api/expiry-risks` and `GET /api/admin/transfers`.
6. **Fix N+1 queries:** Operational endpoints use batched CTEs / `ANY($1::varchar[])` / `LEFT JOIN LATERAL` instead of per-row queries (`riskRows.js`, `adminController.js`, `transferCollaborationController.js`).
7. **Brotli compression:** Built-in zero-dependency `node:zlib` Brotli/Gzip response middleware in `backend/middleware/compression.js` (compresses JSON payloads ≥ 1 KB). Vercel also serves static assets with Brotli automatically.

## LOOKS GOOD (8–13)
8. **Skeleton loaders:** Shimmer skeleton kit in `frontend/src/components/Skeleton.jsx` wired across `ProtectedRoute`, `HomeDashboard`, `Dashboard`, `AdminDashboard`, `MapView`, `InventoryView`, `ExpiryView`, `ProcurementView`, `RecommendationsView`, `TransferCenter`, and `AdminTransferOversight`.
9. **Optimistic UI:** Surplus listing withdrawal in `TransferCenter.jsx` updates immediately and rolls back on error. Inventory approvals remain strictly server-confirmed so stock balances are never faked before Postgres commits.
10. **Prevent layout shifts:** Matching skeleton dimensions, `tabular-nums` numeric formatting, and explicit map container heights (`h-[520px]`).
11. **Responsive layouts:** Mobile-first Tailwind grid/table overflow wrappers across every page.
12. **Empty states:** Clear contextual empty states across inbox, outbox, surplus board, recommendations, expiry, procurement, and oversight views.
13. **Smooth page transitions:** Subtle `page-enter` animation in `Layout.jsx` / `index.css` respecting `prefers-reduced-motion`.

## SECURE (14–19)
14. **Strong password hashing:** `bcryptjs` is used consistently across existing database hashes (kept compatible with live Neon accounts; zero lockouts). Switch to `argon2id` during a planned password-hash migration if moving beyond a hackathon demo.
15. **Keep API keys on the server:** `DATABASE_URL`, `GROQ_API_KEY`, and `N8N_*` secrets live strictly on the backend/AI service and are git-ignored.
16. **RBAC:** Server-enforced `PHC`, `DISTRICT_ADMIN`, and `STATE_ADMIN` scoping across inventory, expiry, procurement, alerts, transfers, and oversight.
17. **Prevent SQL injection:** Every query uses parameterized `$1, $2, ...` placeholders.
18. **Rate limiting:** Zero-dependency sliding-window rate limiter (`backend/middleware/security.js`) wired in `backend/server.js` (180 req/min general `/api` limit) and `backend/routes/index.js` (25 login attempts / 15 min on `POST /api/auth/login`).
19. **Secure cookies:** `authController.js` sets/clears an `HttpOnly` session cookie (`Secure; SameSite=None` in production) and `authMiddleware.js` accepts either `Bearer` token or the cookie, paired with `withCredentials: true` in `api.js` and hardened security headers (`X-Content-Type-Options`, `X-Frame-Options`, `HSTS`, `Referrer-Policy`, `CORP`) in `backend/middleware/security.js`.

## SCALABLE (20–25)
20. **Horizontal scaling:** Configure multiple instances in Render (requires Redis-backed cache/idempotency store for cross-instance sharing).
21. **Job queue:** Transactional `integration_outbox` worker (`backend/services/integrationOutbox.js`) uses `FOR UPDATE SKIP LOCKED` with exponential-backoff retries (safe for multiple workers).
22. **Stateless servers:** Auth sessions live in PostgreSQL (`user_session`), not in process memory.
23. **Load balancing:** Handled automatically by Render/Vercel edge networking when scaling instances.
24. **Circuit breakers:** `backend/services/circuitBreaker.js` wraps AI service requests in `forecastClient.js` so repeated failures fail fast to `avg_30d` fallback instead of stalling requests.
25. **Idempotency keys:** Supported on both `POST /api/transfers/requests` (`backend/middleware/idempotency.js` + auto-generated UUID from `frontend/src/services/api.js`) and n8n outbound events (`integration_outbox.idempotency_key`).

## RELIABLE (26–32)
26. **Automated backups:** Enable Neon point-in-time restore / scheduled snapshots in the Neon Console.
27. **Structured logging:** JSON request/error logger in `backend/services/logger.js` with `X-Request-Id` correlation (no passwords, tokens, or phone numbers logged).
28. **OpenTelemetry tracing:** Not yet connected; add `@opentelemetry/sdk-node` + OTLP exporter when deploying to an observability stack (Grafana Tempo, Honeycomb, Datadog).
29. **API timeouts:** Axios client defaults to `25s` timeout (`frontend/src/services/api.js`), Postgres pool enforces `10s` connect / `15s` statement timeouts (`backend/models/db.js`), and AI calls use `6s` timeout.
30. **Integration tests:** Added `backend/test/api.integration.test.js` plus unit tests for circuit breaker, cache, metrics, risk, procurement, expiry, transfer workflow, and admin scope (`node --test backend/test/*.test.js`).
31. **Automated rollbacks:** Render supports instant 1-click rollback per deploy; graceful `SIGTERM`/`SIGINT` shutdown drains active connections cleanly in `backend/server.js`.
32. **Monitor p95 latency:** Rolling p50 / p95 / p99 latency and 5xx counters exposed to authenticated admins at `GET /api/admin/metrics` (`backend/services/metrics.js`).
