# Health Help — Medicine Supply Intelligence

An AI-assisted medicine supply intelligence and peer-to-peer redistribution platform **designed with government health officials in mind** — built for **State Health Administrators**, **District Health Officials / Chief Medical Officers (CMOs)**, and **Primary Health Centre (PHC) Officers**. It predicts stock-out risk, identifies near-expiry batches, coordinates human-approved PHC-to-PHC transfers (with partial offers and delivery tracking), and provides a jurisdiction-scoped control tower — using **real geolocated PHCs with synthetic operational data**.

> **Live Demo:**
> - **Frontend (Vercel):** https://health-stack-mu.vercel.app
> - **Backend API health (Render):** https://health-stack-0m48.onrender.com/api/health
> - **Synthetic demo accounts:** [`DEMO_CREDENTIALS.md`](./DEMO_CREDENTIALS.md) *(hackathon demo data only — do not use with real patient or production data)*

---

## 1. The Real-World Problem

Imagine a hospital or clinic where a patient needs an essential medicine, but the pharmacy has run out of stock. The medicine may already be sitting unused at a nearby healthcare facility — yet the two facilities have no effective way to see that availability, predict shortages, or coordinate supplies.

Healthcare systems struggle with:
- Unexpected shortages of essential medicines
- Poor visibility into medicine inventory across facilities
- Expiry of medicines due to poor demand planning
- Delayed procurement and replenishment
- Inefficient distribution of available resources

## 2. The Challenge & How Health Help Solves It

**Objective:** Prevent medicine shortages before they happen rather than reacting after stock runs out, using digital inventory records, historical consumption, batch expiry dates, and simulated supply-chain data.

| Core Challenge Pillar | How Health Help Addresses It | Key Code |
|---|---|---|
| **1. Predictive Stockout Intelligence** | XGBoost 7-day rolling demand forecast (with `avg_30d` fallback) compared against supplier lead times (`<1×` CRITICAL, `<2×` HIGH, `<3×` WARNING) to predict what runs out and when. | `ai/forecasting/forecast.py`, `backend/services/risk.js`, `backend/services/riskRows.js` |
| **2. Medicine Expiry Intelligence** | First-expired-first-out (FEFO) batch waste projection identifies stock likely to expire unused and flags `EXPIRED` / `HIGH` / `MEDIUM` / `LOW` / `OK` actions. | `backend/services/expiry.js`, `backend/controllers/expiryController.js`, `frontend/src/pages/ExpiryView.jsx` |
| **3. Smart Resource Redistribution** | Matches shortages with nearby surplus or near-expiry batches (≤ 250 km) capped by donor safety floors and recipient demand before expiry, with full PHC-to-PHC approval & partial-offer workflow. | `backend/services/expiryRedistribution.js`, `backend/controllers/recommendationController.js`, `backend/controllers/transferCollaborationController.js`, `frontend/src/pages/TransferCenter.jsx` |
| **4. Intelligent Procurement Planning** | Calculates order quantities covering lead time + 7-day review period + safety stock, deducting current stock, unapplied approved inbound transfers, and in-flight negotiations (`proposed`, `partial_offered`, `requester_accepted`). | `backend/services/procurement.js`, `backend/controllers/procurementController.js`, `frontend/src/pages/ProcurementView.jsx` |
| **5. AI Decision Intelligence** | Explains why a shortage occurs, which PHCs are affected, batch expiry impact, and how the recommended transfer lowers risk — in English and Hindi via GroqCloud (deterministic fallback when offline). | `ai/groq/groq_service.py`, `backend/controllers/recommendationController.js`, `frontend/src/pages/RecommendationsView.jsx` |

> **Scope note:** *No physical intervention is required.* All stock, consumption, footfall, batch, expiry, and lead-time figures are simulated to demonstrate the complete intelligence, redistribution, and authorized human decision-making workflow.

### Designed for Government Health Officials

Health Help is built specifically around the day-to-day workflows, accountability standards, and administrative hierarchy of public healthcare governance:

| Government Role | What They Need | How Health Help Supports Them |
|---|---|---|
| **PHC Officers / Medical Officers in Charge** | Fast, dignified stock coordination without exposing facility data to peers | Private own-PHC inventory scope (`403` on cross-PHC reads), message-style **Transfer Requests** inbox, safety-floor guardrails, partial offers, and respectful **Unable to fulfill** wording with reasons |
| **District Health Officials / CMOs (`DISTRICT_ADMIN`)** | Visibility into district shortages, stalled transfers, and avoidable expiry waste | Jurisdiction-locked district overview, stalled-transfer alerts (>24h), masked delivery phone numbers, audited escalation notes, and formula-safe CSV exports for review meetings |
| **State Health Administrators (`STATE_ADMIN`)** | State-wide oversight across districts without losing local accountability | Multi-district hotspot table, procurement planning across PHCs, WhatsApp/n8n outbox monitoring with audited retries, and role-based access enforcement |

**Public-sector design principles built in:**
- **Human-in-the-loop accountability:** AI only forecasts and explains; every transfer, partial offer, approval, and escalation requires an authorized official with an append-only audit trail.
- **Bilingual accessibility:** Transfer recommendations and shortage explanations are provided in **English and Hindi** so officers across regions can act quickly.
- **Data minimization & privacy:** No patient-level records are stored, driver phone numbers are masked in admin views and scrubbed after n8n dispatch, and spreadsheets are protected against formula injection.
- **Operational clarity over clutter:** Calm editorial UI with role-separated portals (**PHC Admin** and **Administrator**), readable typography, and zero misleading "live production" claims on simulated data.

## 3. Realistic Example (Seeded Live Demo Scenario)

The challenge scenario mirrors the exact pattern seeded in [`data/04_seed_demo_and_batches.py`](./data/04_seed_demo_and_batches.py):

| Medicine | Facility A (`PHC001` · Amepur) | Facility B (`PHC003` · Asadia) | Facility C (`PHC004` · Thulma dhankesara) |
|---|---|---|---|
| **Medicine X — Amoxicillin (`MED003`)** | **4.0 days cover** (shortage) | **45.0 days cover** (surplus; 40% expires in 12 days) | 12.0 days cover (moderate) |
| **Medicine Y — ORS (`MED002`)** | **40.0 days cover** (surplus; 80% expires in 25 days) | **4.5 days cover** (shortage) | 11.0 days cover (moderate) |
| **Medicine Z — Paracetamol (`MED001`)** | 10.0 days cover (lowish) | 9.0 days cover (lowish) | **50.0 days cover** (surplus; 45% expires in 14 days) |

*(Additionally, `PHC002` · Badokher holds over-stocked **Insulin (`MED004`)** at `MEDIUM` expiry risk and an already-`EXPIRED` **Cough Syrup (`MED007`)** batch so expiry workflows are visible immediately.)*

**End-to-end decision workflow demonstrated in the app:**
1. The system detects that **Facility A (`PHC001`)** is about to run out of **Amoxicillin**, while **Facility B (`PHC003`)** holds surplus stock with a near-expiry batch.
2. It verifies donor safety floor (`max(2 × lead_time × demand, minimum_stock)`), recipient demand before expiry, distance (≤ 250 km), and earliest-expiring batch (FEFO).
3. It surfaces an explained transfer recommendation (English & Hindi) and lets the requester send a transfer request.
4. Authorized staff at `PHC003` see the request inside their **Messages & Transfer Requests** inbox, inspect their safety-floor limit, and **Approve**, **Offer partial** (with a note), or mark **Unable to fulfill** (with a required reason).
5. On final approval, PostgreSQL atomically updates both facilities' stock snapshots and batches, while delivery tracking (`dispatch_requested → picked_up → delivered`) and optional n8n/WhatsApp alerts proceed separately.

## Solution Flow

1. **Forecast** — estimate daily medicine demand from historical consumption and patient footfall
2. **Predict risk** — compare projected stock cover against each medicine's supplier lead time
3. **Manage expiry** — project batch waste using first-expired-first-out (FEFO) consumption
4. **Redistribute** — match shortages with nearby batches (≤ 250 km) that the receiving PHC can consume before expiry
5. **Coordinate transfers** — PHCs request stock directly, from recommendations, or from surplus listings, negotiate partial quantities with notes/replies, and track approval + delivery in a message-style inbox
6. **Oversee at district/state level** — administrators monitor hotspots, stalled transfers, expiry waste, procurement, and failed WhatsApp/n8n notifications within their assigned jurisdiction
7. **Plan procurement** — calculate order quantities after deducting current stock, unapplied approved inbound transfers, and in-flight negotiations (`proposed`, `partial_offered`, `requester_accepted`)
8. **Explain** — GroqCloud explains deterministic recommendations in English and Hindi when configured, with deterministic fallback text

---

## Features

### Public & Authentication
- **Public landing & demo overview** — clear illustrative overview before sign-in
- **Public resilience map** — Leaflet map of active PHCs color-coded by coarse risk (`NORMAL` / `WARNING` / `CRITICAL`)
- **Dual-portal centered login** — clean Instagram-simple centered card with separate **Administrator** (`/login?role=admin`) and **PHC Admin** (`/login?role=phc`) cards that open in new tabs (side phone preview removed), blank inputs by default (no hardcoded passwords in the frontend bundle), and a link to [`DEMO_CREDENTIALS.md`](./DEMO_CREDENTIALS.md)
- **Database-backed session auth** — bcrypt password hashes and SHA-256-hashed opaque session tokens in PostgreSQL
- **Legal pages** — Privacy Policy, Terms of Use, and Contact Us

### PHC Operational Workspace
- **Messages & Transfer Requests inbox** — Instagram/Facebook-style message feed on the PHC Dashboard plus a live action-needed badge on the **Transfers** tab (polls every 30s), deep-linking straight to each request brief
- **Strict inventory privacy** — each PHC can **only** view its own inventory, expiry risks, procurement plan, and alerts (cross-PHC reads return `403 Forbidden`); donor dropdowns show distance/district only, never another PHC's exact stock
- **Direct, recommended, & surplus requests** — send transfer requests from the direct request form (≤ 250 km), AI redistribution recommendations, or posted surplus batches
- **Donor safety-floor guardrails** — incoming cards and the Transfer Brief modal show the donor's stock, 2× lead-time safety floor, earliest feasible batch, and max safe transferable quantity, disabling unsafe full approvals and offering a 1-click **Fill `<max>` offer** button
- **Partial-offer negotiation & respectful rejection** — `proposed → partial_offered → requester_accepted → approved` with optional offer/reply messages, comments, or **Unable to fulfill** with a required reason
- **Atomic inventory & batch updates** — final approval locks `transfer`, `inventory`, and `inventory_batch` rows in a PostgreSQL transaction, revalidates safety floor / expiry capacity / earliest-batch rules, updates snapshots, and creates recipient batch `T-<transfer_id>`
- **Post-approval delivery dispatch popup** — approving a transfer auto-opens a modal to enter the **authorized worker name**, **mobile number**, **delivery deadline (hours)** (`2h–48h` presets or custom), and optional instructions with a live Google Maps-linked message preview; clicking **Open in WhatsApp ↗** or **Open in SMS** sends from the **user's own device**, auto-saves the assignment, closes the popup, and opens the full Transfer Brief (also summarized on the inbox card)
- **Separate delivery lifecycle** — `dispatch_requested → picked_up → delivered` (or `delivery_issue`), with role-gated actions (donor marks picked up, requester confirms delivered, either reports an issue)
- **Surplus stock board** — publish eligible unexpired batch surplus above the safety floor and withdraw listings; nearby PHCs see distance-sorted offers

### District & State Administrator Control Tower
- **Jurisdiction-scoped dashboard** — `STATE_ADMIN` (e.g., Uttar Pradesh, Rajasthan) and `DISTRICT_ADMIN` (e.g., Allahabad) KPIs: PHCs in scope, critical/warning alerts, open/stalled transfers (>24h), projected waste, and waste avoided
- **District hotspot breakdown** — sortable table highlighting districts with stalled requests, delivery issues, and critical alerts
- **Transfer oversight queue** (`/transfers` admin view) — filter by status and attention (`open`, `stalled`, `delivery_issue`), inspect full timeline, **authorized worker name**, **delivery deadline**, **delivery window**, **pickup instructions**, and masked phone numbers (`***XXXX`), and post audited `admin_comment` escalation notes
- **WhatsApp / n8n outbox monitor** — inspect `pending` / `processing` / `sent` / `failed` notification jobs and retry failed deliveries with an audited `admin_retry_notification` event
- **District filtering & safe CSV export** — available on both **Expiry Risk** and **Procurement Plan** views (neutralizes spreadsheet formula injection)

### Intelligence & AI
- **Demand forecasting** — XGBoost 7-day rolling forecast using weekday 8-week average footfall (`avg_30d` fallback if the Python service is offline)
- **Stock-out risk engine** — lead-time-based thresholds (`<1×` CRITICAL, `<2×` HIGH, `<3×` WARNING, else LOW)
- **Expiry intelligence** — FEFO batch waste projection (`EXPIRED` / `HIGH` / `MEDIUM` / `LOW` / `OK`)
- **English / Hindi AI explanations** — optional GroqCloud explanations grounded in structured facts; deterministic fallback works without `GROQ_API_KEY`
- **Federated-learning simulation** — standalone FedAvg demo script (`ai/federated/simulate_fl.py`); not a live deployment across PHCs

### UI / UX Craft
- **Warm editorial design system** — linen ivory (`#FBF8F1`), deep forest green (`#143D2B`), terracotta (`#B9382C`), ochre (`#D49A2A`), semantic colored nav tabs, and crisp card accents
- **Human-crafted typography** — `Fraunces` optical serif headlines + `IBM Plex Sans` UI/body (`tabular-nums`) + `IBM Plex Mono` codes + global **Title Case** (`text-transform: capitalize`) on UI chrome
- **Interactive polish** — sunlit cursor-tracking hover glow on hero banners, smooth page transitions (`prefers-reduced-motion` aware), shimmer skeleton loaders on every page & auth guard, optimistic surplus listing withdrawal, and clean empty states
- **Streamlined header** — clean top chrome with live transfer action badge (redundant `System Live` polling removed)

### Performance, Reliability & Hardening
- **Route code-splitting** — `React.lazy` + `Suspense` keeps initial JS at ~237 kB (~79 kB gzip) with zero Vite chunk warnings
- **Debounced search** — 250ms debounce hook on inventory & expiry filters
- **Response compression & caching** — zero-dependency Brotli/Gzip API compression (`backend/middleware/compression.js`) + 30s LRU TTL cache on `/api/public/map` (`backend/services/cache.js`) + 5-min forecast cache
- **Security hardening** — zero-dependency security headers (`nosniff`, `DENY`, `HSTS`, `Referrer-Policy`, `CORP`), cookie parser, `HttpOnly; Secure` session cookies alongside Bearer tokens, and rate limiting (`180 req/min` on `/api`, `25 attempts / 15 min` on login)
- **Scalability & resilience** — AI circuit breaker (`backend/services/circuitBreaker.js`), `Idempotency-Key` support on `POST /api/transfers/requests` and n8n outbox events, `FOR UPDATE SKIP LOCKED` job worker, DB/API timeouts (`25s` Axios, `10s` connect / `15s` statement), and graceful `SIGTERM`/`SIGINT` shutdown
- **Observability & testing** — structured JSON request logging with `X-Request-Id`, rolling p50/p95/p99 latency & 5xx metrics at `GET /api/admin/metrics`, API pagination (`limit`/`offset`/`total`/`has_more`), and **20 automated unit & integration tests** (`node --test backend/test/*.test.js`). See [`docs/production-readiness.md`](./docs/production-readiness.md) for the full 32-item checklist.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Recharts, Leaflet (`react-leaflet`), Axios |
| Backend | Node.js (ESM), Express, `pg`, `bcryptjs`, `cors`, `axios` |
| Database | PostgreSQL (hosted on Neon) |
| AI / ML | Python, FastAPI, Pandas, NumPy, Scikit-learn, XGBoost |
| GenAI | GroqCloud API (optional; deterministic fallback built in) |
| Automation | n8n webhook + transactional `integration_outbox` worker (WhatsApp notifications) |
| Deployment | Vercel (frontend SPA) + Render (backend API) + Neon (PostgreSQL) |

---

## Architecture

```text
React Frontend (Vercel — SPA rewrite via frontend/vercel.json)
      │
      ▼
Node.js / Express API (Render — render.yaml)
      ├── Role & Jurisdiction RBAC (PHC / DISTRICT_ADMIN / STATE_ADMIN)
      ├── PostgreSQL (Neon — operational data, batches, sessions, transfers, outbox)
      ├── Expiry-aware redistribution & procurement engines (deterministic)
      ├── Integration outbox worker (polls every 5s → n8n webhook w/ retries & backoff)
      └── Python FastAPI AI Service (optional at runtime; avg_30d / text fallback)
            ├── Demand Forecast (XGBoost)
            ├── Stock-Out Risk
            ├── GroqCloud (English explanations + Hindi translation)
            └── Federated Learning (standalone simulation script)
```

Eligibility, quantities, safety floors, expiry checks, permissions, state transitions, and inventory writes are **100% deterministic and server-validated** in Node.js + PostgreSQL. GroqCloud only explains supplied facts and never approves or decides quantities.

---

## Security & Access Control

- **Authentication**: opaque random tokens hashed with SHA-256 in `user_session`; passwords hashed with `bcryptjs`; sessions expire and support logout revocation.
- **No frontend hardcoded secrets**: `Login.jsx` always starts with blank inputs; no passwords are bundled in `frontend/dist`.
- **PHC inventory isolation**: `GET /api/inventory`, `/api/inventory/:phcId`, `/api/expiry-risks`, `/api/procurement`, `/api/alerts`, and `/api/dashboard/summary` restrict `PHC` users strictly to their own `phc_id`.
- **Jurisdiction-scoped admins**: `app_user.assigned_state` / `assigned_district` limit `STATE_ADMIN` and `DISTRICT_ADMIN` reads, oversight, and outbox retries on the server.
- **Participant-level transfer permissions**: only the requester can cancel or accept/decline partial offers; only the donor can offer partial quantities, approve, mark unable to fulfill, or assign delivery; unrelated PHCs receive `403 Forbidden`.
- **Delivery PII hygiene & allowlist guard**: driver/contact phone numbers require E.164 format, are masked (`***XXXX`) in admin views, and are stripped from `integration_outbox` and `transfer_delivery` once accepted/reported by n8n. Setting `ALLOWED_NOTIFY_PHONES` ensures non-allowlisted numbers are queued in `notification_mode: "log_only"` without phone numbers so public visitors cannot trigger outbound messages from an operator's account.
- **Git-ignored secrets**: `.env`, `backend/.env`, `ai/.env`, `db/.env`, and locally generated `backend/PHC_CREDENTIALS.md` are excluded via `.gitignore`.
- **Safe CSV exports**: spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) are neutralized before export.

> **Demo credential notice:** [`DEMO_CREDENTIALS.md`](./DEMO_CREDENTIALS.md) contains synthetic hackathon demo passwords only. Rotate all credentials and disable public demo accounts before any real deployment.

---

## Dataset

- **Facility locations**: real geolocated Primary Health Centres sourced from the [All India Health Centres Directory](https://www.data.gov.in/catalog/all-india-health-centres-directory). The operational demo uses 24 active PHCs across Uttar Pradesh (`Allahabad`, `Pilibhit`, `Sant Ravidas Nagar`) and Rajasthan (`Ajmer`, `Jhalawar`, `Rajsamand`).
- **Bed/staffing estimates**: simulated per-facility estimates calibrated against public state-level aggregates and IPHS norms; not real PHC-level staffing records.
- **Operational data**: stock, consumption, patient footfall, inventory batches, expiry dates, supplier lead times, and shelf lives are **simulated**. Dates are anchored to `MAX(date) FROM consumption` (the dataset's as-of date).
- **Seeded demo scenario**: `data/04_seed_demo_and_batches.py` deliberately shapes shortage, surplus, and expiry flows across `PHC001`–`PHC004` (`MED001`–`MED004`, `MED007`) so core workflows are immediately visible.
- Pipeline scripts:
  - [`data/01_clean_phcs.py`](./data/01_clean_phcs.py) — cleans and samples the raw facility directory
  - [`data/02_medicines.py`](./data/02_medicines.py) — builds the medicine master list
  - [`data/03_generate_timeseries.py`](./data/03_generate_timeseries.py) — generates footfall, consumption, and inventory time series
  - [`data/04_seed_demo_and_batches.py`](./data/04_seed_demo_and_batches.py) — seeds shortage/surplus/expiry demo batches
  - [`db/load_data.py`](./db/load_data.py) — loads generated CSVs into PostgreSQL

### Forecast evaluation

The current chronological 30-day next-day holdout reports XGBoost MAE **2.02** versus **3.08** for the naive 7-day-average baseline (using same-day footfall, which is not known in advance). In the 7-day-horizon backtest, XGBoost and the 30-day-average baseline each reported MAE **1.54**. Accordingly, the forecast is wired into decisions with an automatic `avg_30d` fallback when the AI service is unavailable, without claiming superiority at the 7-day horizon.

---

## Project Structure

```text
Health_stack/
├── frontend/
│   ├── vercel.json                       # SPA rewrite rule for client-side routes
│   └── src/
│       ├── components/
│       │   ├── HomeDashboard.jsx         # Routes Demo / PHC / Admin dashboards
│       │   ├── Layout.jsx                # Header, nav pill, live transfer badge
│       │   ├── ProtectedRoute.jsx
│       │   └── SiteFooter.jsx
│       ├── context/
│       │   └── AuthContext.jsx
│       ├── pages/
│       │   ├── AdminDashboard.jsx        # Jurisdiction-scoped control tower
│       │   ├── AdminTransferOversight.jsx# Oversight queue, notes, outbox retry
│       │   ├── Dashboard.jsx             # PHC dashboard + Messages inbox
│       │   ├── DemoDashboard.jsx         # Public demo overview
│       │   ├── ExpiryView.jsx            # FEFO expiry table + district filter + CSV
│       │   ├── InventoryView.jsx         # PHC-isolated / admin-scoped stock view
│       │   ├── LegalPages.jsx            # Privacy, Terms, Contact
│       │   ├── Login.jsx                 # Centered dual-portal sign-in
│       │   ├── MapView.jsx               # Public Leaflet resilience map
│       │   ├── ProcurementView.jsx       # Order plan + district filter + CSV
│       │   ├── RecommendationsView.jsx   # Expiry-aware matches + EN/HI AI reasons
│       │   └── TransferCenter.jsx        # Requests, partial offers, surplus, delivery
│       ├── services/
│       │   └── api.js
│       └── utils/
│           └── csv.js                    # Formula-safe CSV exporter
├── backend/
│   ├── controllers/
│   │   ├── adminController.js
│   │   ├── alertController.js
│   │   ├── authController.js
│   │   ├── dashboardController.js
│   │   ├── expiryController.js
│   │   ├── inventoryController.js
│   │   ├── patientController.js
│   │   ├── phcController.js
│   │   ├── procurementController.js
│   │   ├── publicMapController.js
│   │   ├── recommendationController.js
│   │   ├── transferCollaborationController.js
│   │   └── transferController.js
│   ├── middleware/
│   │   └── authMiddleware.js
│   ├── models/
│   │   └── db.js
│   ├── routes/
│   │   └── index.js
│   ├── scripts/
│   │   ├── provisionPhcUser.js           # Generates random creds to git-ignored file
│   │   └── setDemoPasswords.js           # Syncs 24 PHC + 3 admin demo accounts
│   ├── services/
│   │   ├── adminScope.js                 # Role/jurisdiction checks & phone masking
│   │   ├── expiry.js
│   │   ├── expiryRedistribution.js
│   │   ├── forecastClient.js
│   │   ├── integrationOutbox.js          # Background n8n delivery worker
│   │   ├── procurement.js
│   │   ├── risk.js
│   │   ├── riskRows.js
│   │   └── transferWorkflow.js           # State permissions & inbox notifications
│   ├── test/                             # Node built-in unit tests (node:test)
│   │   ├── adminScope.test.js
│   │   ├── expiryRedistribution.test.js
│   │   ├── procurement.test.js
│   │   ├── risk.test.js
│   │   └── transferWorkflow.test.js
│   ├── runSql.cjs
│   └── server.js
├── ai/
│   ├── main.py                           # FastAPI entrypoint (port 8000)
│   ├── forecasting/forecast.py           # XGBoost 7-day rolling forecast
│   ├── stockout/risk.py
│   ├── groq/groq_service.py              # Optional GroqCloud explain + Hindi translate
│   └── federated/simulate_fl.py          # Standalone FedAvg simulation
├── data/
│   ├── 01_clean_phcs.py
│   ├── 02_medicines.py
│   ├── 03_generate_timeseries.py
│   ├── 04_seed_demo_and_batches.py
│   └── *.csv
├── db/
│   ├── schema.sql
│   ├── auth_migration.sql
│   ├── expiry_migration.sql
│   ├── lead_time_migration.sql
│   ├── transfer_workflow_migration.sql
│   ├── transfer_collaboration_migration.sql
│   ├── admin_scope_migration.sql
│   ├── delivery_worker_migration.sql
│   └── load_data.py
├── docs/
│   ├── n8n-dispatch-workflow.json        # Ready-to-import safe n8n dispatch workflow
│   ├── phc-transfer-workflow-plan.md
│   └── production-readiness.md
├── DEMO_CREDENTIALS.md                   # Synthetic demo logins for judges
├── render.yaml                           # Render Blueprint for backend API
└── README.md
```

---

## Getting Started

### Prerequisites
- Node.js (v18+)
- Python (3.10+)
- A PostgreSQL database (configured for Neon)
- Optional: GroqCloud API key and n8n + WhatsApp Business credentials

### Local Installation (PowerShell)

```powershell
# Clone the repository
git clone https://github.com/shlokgitt/Health_stack.git
cd Health_stack

# 1. Backend setup & database migrations (set DATABASE_URL in backend/.env)
cd backend
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
node runSql.cjs ..\db\schema.sql
node runSql.cjs ..\db\auth_migration.sql
node runSql.cjs ..\db\expiry_migration.sql
node runSql.cjs ..\db\lead_time_migration.sql
node runSql.cjs ..\db\transfer_workflow_migration.sql
node runSql.cjs ..\db\transfer_collaboration_migration.sql
node runSql.cjs ..\db\admin_scope_migration.sql
node runSql.cjs ..\db\delivery_worker_migration.sql
Set-Location ..

# 2. Load synthetic data (set DATABASE_URL in db/.env)
if (-not (Test-Path db\.env)) { Copy-Item db\.env.example db\.env }
python -m pip install -r ai\requirements.txt
Push-Location data
python 04_seed_demo_and_batches.py
Pop-Location
python db\load_data.py

# 3. Provision demo accounts (24 PHCs + 3 admins matching DEMO_CREDENTIALS.md)
#    Or run scripts/provisionPhcUser.js for random local passwords in backend/PHC_CREDENTIALS.md
node --env-file=backend/.env backend/scripts/setDemoPasswords.js

# 4. Run unit tests
node --test backend/test/*.test.js

# 5. Start services (separate terminals)
cd backend; npm run dev                                      # http://localhost:5000
cd ai; python -m uvicorn main:app --reload --port 8000       # http://localhost:8000 (optional)
cd frontend; npm install; npm run dev                        # http://localhost:5173
```

> **Windows + OneDrive tip:** If `node --watch` restarts repeatedly while editing inside a synced OneDrive folder, run `npm start` instead of `npm run dev` in `backend/`.

---

## Environment Variables

| Service | Variable | Purpose |
|---|---|---|
| Backend (`backend/.env` / Render) | `DATABASE_URL` | PostgreSQL connection string |
| Backend | `AI_SERVICE_URL` | Python FastAPI base URL (default `http://localhost:8000`) |
| Backend | `N8N_WEBHOOK_URL` | Optional n8n webhook receiving delivery dispatch events |
| Backend | `N8N_WEBHOOK_SECRET` | Bearer secret sent to n8n |
| Backend | `N8N_CALLBACK_SECRET` | Bearer secret required on `/api/integrations/n8n/delivery-status` |
| Backend | `ALLOWED_NOTIFY_PHONES` | Optional comma-separated E.164 allowlist; non-matching numbers queue in safe `log_only` mode without phone PII |
| Backend script (`setDemoPasswords.js`) | `ALLOW_DEMO_PASSWORDS` | Must be `"true"` if running against `NODE_ENV=production` |
| AI service (`ai/.env`) | `GROQ_API_KEY` | Optional GroqCloud API key (fallback works without it) |
| AI service | `GROQ_MODEL` | Model name (default `openai/gpt-oss-120b`) |
| Frontend (`frontend/.env` / Vercel) | `VITE_API_URL` | Backend API base ending in `/api` (e.g., `https://health-stack-0m48.onrender.com/api`) |

---

## Deploying with Vercel and Render

### Backend (Render — [`render.yaml`](./render.yaml))
1. Create a Render Web Service from this repo (or Blueprint) with:
   - **Root Directory:** `backend` *(no trailing `/`)*
   - **Build Command:** `npm ci`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
2. Set `DATABASE_URL` in Render **Environment** to the **exact** PostgreSQL database/branch that contains your migrated tables (plus optional `N8N_*` and `AI_SERVICE_URL` variables).
3. Verify `https://<your-render-url>.onrender.com/api/health` returns `{"status":"ok"}`.

### Frontend (Vercel)
1. Set **Root Directory** to `frontend`, **Build Command** to `npm run build`, and **Output Directory** to `dist`.
2. [`frontend/vercel.json`](./frontend/vercel.json) handles SPA rewrites so direct links and new-tab portal URLs (`/login?role=admin`, `/login?role=phc`, `/transfers`, `/inventory`) never 404.
3. Add `VITE_API_URL` = `https://<your-render-url>.onrender.com/api` in **Environment Variables** (Production), then **Redeploy** so Vite bakes the URL at build time.

---

## API Overview

### Public & Auth
```text
GET  /api/health                           # DB readiness probe
GET  /api/public/map                       # Active PHCs + coarse risk label
POST /api/auth/login                       # Username (trimmed) + password → token + scoped user
GET  /api/auth/me                          # Current authenticated user
POST /api/auth/logout                      # Revoke current session
```

### Operational (Authenticated & Scoped)
```text
GET  /api/dashboard/summary                # Network counts + scoped alerts
GET  /api/phcs                             # Facility directory (?active=true)
GET  /api/phcs/:id                         # Single PHC details
GET  /api/inventory                        # Own PHC (PHC) or scoped PHCs (admin)
GET  /api/inventory/:phcId                 # Own PHC or admin-scoped only (else 403)
GET  /api/patients/:phcId                  # Footfall history
GET  /api/alerts                           # Scoped stock-out alerts
GET  /api/forecasts/:phcId                 # Proxies Python AI service
POST /api/predictions/stockout             # Proxies Python AI stock-out prediction
GET  /api/recommendations                  # Ranked expiry-aware transfer matches + EN/HI text
GET  /api/expiry-risks                     # Scoped FEFO batch waste projection
GET  /api/procurement                      # Scoped order plan minus approved/in-flight transfers
```

### PHC-to-PHC Transfer Collaboration
```text
GET    /api/transfers/notifications        # Actionable message feed + unread/action count
GET    /api/transfers/inbox                # Incoming requests for donor PHC (with safety floor)
GET    /api/transfers/outbox               # Outgoing requests sent by requester PHC
GET    /api/transfers/:id                  # Request brief, timeline & delivery status
POST   /api/transfers/requests             # Create direct/recommended/surplus request
POST   /api/transfers/:id/offers           # Donor offers partial quantity + optional message
POST   /api/transfers/:id/accept-offer     # Requester accepts partial offer + optional reply
POST   /api/transfers/:id/decline-offer    # Requester declines partial offer + optional reply
POST   /api/transfers/:id/approve          # Atomic approval & inventory/batch update
POST   /api/transfers/:id/unable-to-fulfill# Donor closes request with required reason
POST   /api/transfers/:id/cancel           # Requester cancels open request
POST   /api/transfers/:id/comments         # Append-only comment thread
POST   /api/transfers/:id/delivery         # Donor assigns delivery & queues n8n event
PATCH  /api/transfers/:id/delivery         # Update picked_up / delivered / delivery_issue
GET    /api/transfers/surplus/mine         # Donor's eligible unexpired surplus batches
GET    /api/transfers/surplus              # Distance-sorted active surplus listings
POST   /api/transfers/surplus              # Publish surplus listing
DELETE /api/transfers/surplus/:offerId     # Withdraw active surplus listing
GET    /api/transfers                      # Scoped transfer list (legacy/general)
POST   /api/transfers                      # Create transfer proposal (donor/admin)
POST   /api/transfers/:id/reject           # Reject proposal with required reason
```

### Administrator Oversight (`DISTRICT_ADMIN` / `STATE_ADMIN`)
```text
GET  /api/admin/overview                   # Scoped KPIs, district hotspots, outbox counts
GET  /api/admin/transfers                  # Filterable oversight list (?status=&attention=)
GET  /api/admin/transfers/:id              # Full brief, masked phones, outbox history
POST /api/admin/transfers/:id/comment      # Audited escalation note (admin_comment)
GET  /api/admin/outbox                     # Scoped n8n/WhatsApp outbox monitor
POST /api/admin/outbox/:outboxId/retry     # Re-queue failed notification (audited)
```

### n8n Integration Callback
```text
POST /api/integrations/n8n/delivery-status # Bearer N8N_CALLBACK_SECRET; updates notification status & clears phone PII
```

### WhatsApp / SMS & n8n Dispatch Notifications
For safety on public demos, the post-approval popup offers **Open in WhatsApp ↗** (`wa.me`), **Open in SMS** (`sms:`), and **Copy Message** directly from the **user's own device** — preventing strangers from sending spam from an operator's account.

In parallel, saving an assignment queues `transfer.delivery.dispatch_requested` in `integration_outbox` for automated n8n orchestration. Import [`docs/n8n-dispatch-workflow.json`](./docs/n8n-dispatch-workflow.json) into n8n and configure `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `N8N_CALLBACK_SECRET`, and (recommended) `ALLOWED_NOTIFY_PHONES` on Render:
1. Validate `Authorization: Bearer <N8N_WEBHOOK_SECRET>` (single space after `Bearer`).
2. Respond `200` `{ "accepted": true }` immediately (and deduplicate using `Idempotency-Key` if desired).
3. Send an alert **only** when `notification_mode === "notify"` (via Email, Telegram, or Meta WhatsApp Cloud API test mode).
4. POST `{ "transfer_id": 123, "notification_status": "sent", "provider_message_id": "..." }` (or `"failed"`) to `/api/integrations/n8n/delivery-status` with `Authorization: Bearer <N8N_CALLBACK_SECRET>`.

---

## Demo Credentials (Synthetic Hackathon Data Only)

> Full guide & quick test flow: [`DEMO_CREDENTIALS.md`](./DEMO_CREDENTIALS.md) *(synthetic demo accounts only — rotate passwords before any production deployment)*.

### Administrator Accounts (`/login?role=admin`)

| Role | Jurisdiction | Username | Password |
| --- | --- | --- | --- |
| `STATE_ADMIN` | Uttar Pradesh | `admin_up` | `Admin@UP1` |
| `STATE_ADMIN` | Rajasthan | `admin_rj` | `Admin@RJ1` |
| `DISTRICT_ADMIN` | Allahabad, Uttar Pradesh | `admin_allahabad` | `Admin@ALD1` |

### All 24 PHC Accounts (`/login?role=phc`)

Password pattern: **`Demo@<3-digit PHC number>`** (e.g., `PHC001` → `phc001` / `Demo@001`).

| PHC ID | Facility | District | State | Username | Password |
| --- | --- | --- | --- | --- | --- |
| `PHC001` | Amepur | Allahabad | Uttar Pradesh | `phc001` | `Demo@001` |
| `PHC002` | Badokher | Allahabad | Uttar Pradesh | `phc002` | `Demo@002` |
| `PHC003` | Asadia | Allahabad | Uttar Pradesh | `phc003` | `Demo@003` |
| `PHC004` | Thulma dhankesara | Allahabad | Uttar Pradesh | `phc004` | `Demo@004` |
| `PHC005` | Gabhiya Sarai | Pilibhit | Uttar Pradesh | `phc005` | `Demo@005` |
| `PHC006` | Puranpur | Pilibhit | Uttar Pradesh | `phc006` | `Demo@006` |
| `PHC007` | Pareva baishya | Pilibhit | Uttar Pradesh | `phc007` | `Demo@007` |
| `PHC008` | Gajraula | Pilibhit | Uttar Pradesh | `phc008` | `Demo@008` |
| `PHC009` | Derwa | Sant Ravidas Nagar | Uttar Pradesh | `phc009` | `Demo@009` |
| `PHC010` | Semradh | Sant Ravidas Nagar | Uttar Pradesh | `phc010` | `Demo@010` |
| `PHC011` | Girdbargau | Sant Ravidas Nagar | Uttar Pradesh | `phc011` | `Demo@011` |
| `PHC012` | Durgaganj | Sant Ravidas Nagar | Uttar Pradesh | `phc012` | `Demo@012` |
| `PHC013` | Dadia | Ajmer | Rajasthan | `phc013` | `Demo@013` |
| `PHC014` | Banthali | Ajmer | Rajasthan | `phc014` | `Demo@014` |
| `PHC015` | Birkchiyawas | Ajmer | Rajasthan | `phc015` | `Demo@015` |
| `PHC016` | Shingawal | Ajmer | Rajasthan | `phc016` | `Demo@016` |
| `PHC017` | Kamkheda PHC | Jhalawar | Rajasthan | `phc017` | `Demo@017` |
| `PHC018` | City Dispensary Jhalawar | Jhalawar | Rajasthan | `phc018` | `Demo@018` |
| `PHC019` | Gehoon Kheri | Jhalawar | Rajasthan | `phc019` | `Demo@019` |
| `PHC020` | Harigarh PHC | Jhalawar | Rajasthan | `phc020` | `Demo@020` |
| `PHC021` | Sardargarh | Rajsamand | Rajasthan | `phc021` | `Demo@021` |
| `PHC022` | Pipli Acharyan | Rajsamand | Rajasthan | `phc022` | `Demo@022` |
| `PHC023` | Machind | Rajsamand | Rajasthan | `phc023` | `Demo@023` |
| `PHC024` | Agria | Rajsamand | Rajasthan | `phc024` | `Demo@024` |

---

## Testing

```powershell
$env:NODE_ENV="test"; node --test backend/test/*.test.js   # 20 unit & integration tests
npm --prefix frontend run build                           # Code-split production Vite build check
```

---

## Team

- Shlok

---

## Roadmap / Future Work

- Production Meta WhatsApp Business template approval & Telegram/SMS provider connectors on top of the included n8n workflow template
- Admin user & PHC account management (activate/deactivate accounts, password resets, last-login audit)
- Real federated learning deployment (e.g., Flower) across live PHC nodes with differential privacy
- Emergency-mode simulation for sudden outbreak demand spikes
- Bed and staff allocation forecasting
- Expansion beyond the current 24-PHC pilot across additional states
