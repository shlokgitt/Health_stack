# Health Help — Medicine Supply Intelligence

An AI-powered medicine supply intelligence platform for Primary Health Centres (PHCs). It predicts stock-out risk, identifies medicine at risk of expiring, and recommends transfers between nearby facilities using **real geolocated PHCs with synthetic operational data**.

---

## Problem

Public healthcare systems can struggle to maintain visibility into medicine stocks and patient consumption across their Primary Health Centre network. This can lead to preventable stock-outs and inefficient resource allocation — in the seeded demo, one PHC has surplus insulin while another, a short distance away, is at risk of running out.

## Solution

This platform shifts PHC resource management from **reactive** (wait for a shortage, then react) to **predictive** (forecast the shortage, act before it happens):

1. **Forecast** — estimate daily medicine demand from historical consumption and patient footfall
2. **Predict risk** — compare projected stock cover with each medicine's supplier lead time
3. **Manage expiry** — project batch waste using first-expired-first-out (FEFO) consumption
4. **Redistribute** — match shortages with nearby batches that the receiving PHC can consume before expiry
5. **Plan procurement** — calculate order quantities after stock, inbound transfers, and proposed redistributions
6. **Approve transfers** — authorised PHC staff and district/state administrators can approve or reject proposals
7. **Explain** — GroqCloud can explain deterministic recommendations in English and Hindi when configured

---

## Features

- 📊 **Operational dashboard** — overview with PHC-level drill-down
- 🗺️ **Interactive map** — facilities color-coded by risk (normal / warning / critical)
- 📈 **Demand forecasting** — XGBoost model trained on historical consumption + footfall
- ⚠️ **Stock-out risk engine** — days-of-stock-remaining calculation with risk categorization
- ⌛ **Expiry intelligence** — FEFO batch projections identify stock likely to expire unused
- 🔁 **Redistribution recommendations** — expiry-aware, lead-time-based proposals with batch and distance details
- 🛒 **Procurement planning** — order quantities account for lead time, review period, safety stock, and transfer coverage
- ✅ **Transfer workflow** — proposals are approved or rejected by authenticated staff; approval updates the as-of inventory snapshot and batches
- 🤖 **Recommendation explanations** — optional GroqCloud-generated English/Hindi explanations; deterministic fallback text works without the API
- 🌐 **Hindi localization** — recommendation explanations can be translated to Hindi when GroqCloud is configured
- 🕸️ **Federated-learning simulation** — demonstrates partitioning and weight averaging; it is not deployed federated learning across live PHCs

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, Tailwind CSS, Recharts, Leaflet |
| Backend | Node.js / Express |
| Database | PostgreSQL |
| AI / ML | Python, Pandas, NumPy, Scikit-learn, XGBoost |
| GenAI | GroqCloud API |
| Federated Learning | Simulated (data partitioning + weight averaging) |
| Possible deployment targets | Vercel (frontend) + Railway/Render (backend + DB) |

---

## Architecture

```
React Frontend
      ↓
Node.js / Express API
      ├── PostgreSQL
      ├── Expiry-aware redistribution matching (FEFO batches + recipient demand)
      └── Python AI Service
            ├── Demand Forecast
            ├── Stock-Out Prediction
            ├── Federated Learning (simulated)
            └── GroqCloud (explanations + Hindi localization)
```

Redistribution and procurement quantities are calculated deterministically in the Node.js backend. The Python AI service provides forecasts and stock-out predictions; GroqCloud only explains the supplied facts and does not decide quantities. Federated learning is a code simulation, not a live privacy-preserving deployment.

---

## Dataset

- **Facility locations**: real geolocated Primary Health Centres sourced from the [All India Health Centres Directory](https://www.data.gov.in/catalog/all-india-health-centres-directory). The operational demo uses a selected PHC subset.
- **Bed/staffing estimates**: simulated per-facility estimates calibrated against public state-level aggregates and IPHS norms; they are not real PHC-level staffing records.
- **Operational data**: stock, consumption, patient footfall, inventory batches, expiry dates, supplier lead times, and shelf lives are **simulated**. Footfall drives consumption, and stock depletes and refills on simulated reorder cycles. Live PHC inventory data is not used.
- **Seeded demo scenario**: selected PHC–medicine rows are deliberately adjusted by `data/04_seed_demo_and_batches.py` to make shortage, surplus, and expiry flows visible. This scenario is illustrative, not a live prediction about those facilities.
- Pipeline scripts (rerunnable, config at top of each file):
  - [`data/01_clean_phcs.py`](./data/01_clean_phcs.py) — cleans and samples the raw facility directory
  - [`data/02_medicines.py`](./data/02_medicines.py) — builds the medicine master list
  - [`data/03_generate_timeseries.py`](./data/03_generate_timeseries.py) — generates footfall, consumption, and inventory time series
- Loading into Postgres: [`db/load_data.py`](./db/load_data.py)

### Forecast evaluation

The current chronological 30-day next-day holdout reports XGBoost MAE **2.02** versus **3.08** for the naive 7-day-average baseline. That evaluation uses same-day footfall, which is not known in advance. In the 7-day-horizon backtest, XGBoost and the 30-day-average baseline each reported MAE **1.54**. Therefore the operational forecast is wired into decisions, but is not claimed to outperform a simple method at the 7-day horizon. Forecast and inventory values are simulated.

## Expiry intelligence

Inventory batches are consumed FEFO (first-expired, first-out) to estimate how many units may remain unused by expiry. Expiry-aware transfer proposals identify the donor batch and avoid sending more medicine than the receiving PHC's projected demand can consume before that date.

## Procurement planning

The order plan covers forecast demand over supplier lead time plus a 7-day review period. The configured `minimum_stock` is used as the safety-stock buffer; current stock, unapplied approved inbound transfers, and proposed redistributions are deducted. Expected arrival dates are calculated from the latest date in the simulated dataset, not the wall-clock date.

---

## Project Structure

```
Health_stack/
├── frontend/
│   └── src/
│       ├── components/
│       ├── pages/       # includes expiry and procurement views
│       ├── charts/
│       ├── maps/
│       └── services/
├── backend/
│   ├── controllers/
│   ├── routes/
│   ├── models/
│   ├── middleware/
│   ├── services/        # forecast, risk, expiry, redistribution, procurement
│   └── server.js
├── ai/
│   ├── forecasting/
│   ├── stockout/
│   ├── federated/       # simulated FL logic
│   └── groq/             # explanation + translation calls
├── data/
│   ├── phcs.csv
│   ├── medicines.csv
│   ├── patient_visits.csv
│   ├── consumption.csv
│   ├── inventory.csv
│   ├── 01_clean_phcs.py
│   ├── 02_medicines.py
│   ├── 03_generate_timeseries.py
│   ├── 04_seed_demo_and_batches.py
│   └── inventory_batches.csv
├── db/
│   ├── schema.sql
│   ├── auth_migration.sql
│   ├── expiry_migration.sql
│   ├── lead_time_migration.sql
│   ├── transfer_workflow_migration.sql
│   ├── transfer_collaboration_migration.sql
│   └── load_data.py
└── README.md
```

---

## Getting Started

### Prerequisites
- Node.js (v18+)
- Python (3.10+)
- A PostgreSQL database (the demo is configured for Neon)
- A GroqCloud API key (optional; deterministic fallback explanations are available)

### Installation

```bash
# Clone the repo
git clone https://github.com/shlokgitt/Health_stack.git
cd Health_stack

# Backend and database migrations (set DATABASE_URL in backend/.env)
cd backend
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
node runSql.cjs ..\db\schema.sql
node runSql.cjs ..\db\auth_migration.sql
node runSql.cjs ..\db\expiry_migration.sql
node runSql.cjs ..\db\lead_time_migration.sql
node runSql.cjs ..\db\transfer_workflow_migration.sql
node runSql.cjs ..\db\transfer_collaboration_migration.sql
Set-Location ..

# Load the synthetic data (set DATABASE_URL in db/.env)
if (-not (Test-Path db\.env)) { Copy-Item db\.env.example db\.env }
python -m pip install -r ai\requirements.txt
Push-Location data
python 04_seed_demo_and_batches.py
Pop-Location
python db\load_data.py

# Run the backend in its own terminal
cd backend
npm run dev

# AI service (separate terminal)
cd ai
python -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env } # set GROQ_API_KEY if using GroqCloud
python -m uvicorn main:app --reload --port 8000

# Frontend (separate terminal)
cd frontend
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev             # runs on http://localhost:5173
```

Operational stock, demand, batch, and lead-time values are simulated. The PHC resilience map is public and exposes facility locations with coarse risk labels; other operational pages and transfer actions require authenticated PHC or district/state administrator accounts.

### Environment Variables

```
DATABASE_URL=your_postgresql_connection_string
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
AI_SERVICE_URL=http://localhost:8000
```

### Deploying with Vercel and Render

The frontend and API are separate deployments. The repository includes a Render Blueprint (`render.yaml`) for the Node.js API.

1. In Render, create a Blueprint from this repository and provide `DATABASE_URL` using the connection string for the existing PostgreSQL database. Keep this value in Render's environment settings; do not commit it.
2. Deploy the `health-stack-api` service and confirm its `/api/health` URL returns `{"status":"ok"}`.
3. In the Vercel frontend project's environment variables, set `VITE_API_URL` to the Render service URL ending in `/api` (for example, `https://health-stack-api.onrender.com/api`), then redeploy. Vite embeds this value at build time; `localhost:5000` is only for local development.

---

## API Overview

```
GET  /api/phcs                  # list all PHCs
GET  /api/phcs/:id               # PHC details
GET  /api/inventory/:phcId       # current stock levels
GET  /api/patients/:phcId        # footfall history
GET  /api/alerts                 # active stock-out alerts
GET  /api/forecasts/:phcId       # demand forecast
POST /api/predictions/stockout   # stock-out risk for a given medicine/PHC
GET  /api/recommendations        # ranked redistribution recommendations
GET  /api/expiry-risks           # expiry risk by batch
GET  /api/procurement            # order plan adjusted for transfer coverage
GET  /api/transfers              # proposals and decisions
POST /api/transfers              # create a proposed transfer
POST /api/transfers/:id/approve  # approve and apply the transfer
POST /api/transfers/:id/reject   # reject a proposal
GET  /api/transfers/inbox        # incoming requests for the signed-in PHC
GET  /api/transfers/outbox       # requests sent by the signed-in PHC
POST /api/transfers/requests     # create a PHC-to-PHC request
POST /api/transfers/:id/offers   # offer a partial quantity
POST /api/transfers/:id/delivery # assign delivery and queue n8n notification
```

### WhatsApp delivery notifications

The backend only queues a notification after an approved transfer has a confirmed delivery assignment. To connect n8n, configure `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, and `N8N_CALLBACK_SECRET` in the backend deployment environment. The n8n workflow must authenticate the incoming Bearer secret, use an idempotency key, send a WhatsApp Business message using credentials stored in n8n, then call `/api/integrations/n8n/delivery-status` with the callback secret and `{ "transfer_id": 123, "notification_status": "sent", "provider_message_id": "..." }` (or `"failed"`). Provider credentials are not stored in this repository. No message is sent until the webhook and WhatsApp provider are configured.

---

---

## Team

- Shlok

---

## Roadmap / Future Work

- Real federated learning deployment (e.g. Flower) across live PHC nodes
- Differential privacy and secure aggregation
- Emergency-mode simulation for sudden demand spikes
- Bed and staff allocation prediction
- More granular district/state-level access policies
- Expansion beyond the current pilot states to full national coverage

---

