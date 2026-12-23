# Demo PHC Login Credentials

> **Synthetic hackathon demo only.** All inventory, consumption, batch, and demand data in this demo are simulated. **Do not** use these passwords with real facility records, patient data, or any production deployment. Rotate all passwords and remove/disable the public credentials page before any live deployment.

## Recommended Accounts for Testing the Transfer Workflow

These three active facilities in Allahabad, Uttar Pradesh have seeded shortage, surplus, and near-expiry scenarios so you can test the full transfer lifecycle immediately:

| PHC ID | Facility | Username | Password | Seeded Scenario |
| --- | --- | --- | --- | --- |
| `PHC001` | Amepur | `phc001` | `Demo@001` | Low **Amoxicillin** (4d cover); surplus near-expiry **ORS** |
| `PHC003` | Asadia | `phc003` | `Demo@003` | Surplus near-expiry **Amoxicillin**; low **ORS** (4.5d cover) |
| `PHC004` | Thulma dhankesara | `phc004` | `Demo@004` | Surplus near-expiry **Paracetamol** |

### Quick Demo Flow
1. Sign in as `phc001` (`Demo@001`) → open **Transfers** → request **Amoxicillin** from **Asadia (`PHC003`)**.
2. Sign out and sign in as `phc003` (`Demo@003`) → check the **Messages & Transfer Requests** card on the Dashboard and the badge on **Transfers**.
3. Open the request brief → **Approve**, **Offer partial** (with a note), or mark **Unable to fulfill** (with a reason).
4. If you sent a partial offer, sign back in as `phc001`, accept with a reply, then sign in as `phc003` to confirm and apply stock.

## Administrator Demo Accounts (District & State Control Tower)

Use these accounts on the **Administrator** portal (`/login?role=admin`) to test jurisdiction-scoped KPIs, hotspot tables, transfer oversight, stalled-request escalation notes, and WhatsApp/n8n outbox retry:

| Role | Jurisdiction | Username | Password |
| --- | --- | --- | --- |
| `STATE_ADMIN` | Uttar Pradesh | `admin_up` | `Admin@UP1` |
| `STATE_ADMIN` | Rajasthan | `admin_rj` | `Admin@RJ1` |
| `DISTRICT_ADMIN` | Allahabad, Uttar Pradesh | `admin_allahabad` | `Admin@ALD1` |

## All 24 Active PHC Demo Accounts

Password pattern: **`Demo@<3-digit PHC number>`** (e.g., `PHC001` → `phc001` / `Demo@001`).

| PHC ID | Facility Name | District | State | Username | Password |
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

## Syncing These Passwords to Your Database

Run this once in `backend/` to update all 24 active PHC accounts in PostgreSQL to match this table:

```powershell
cd backend
node scripts/setDemoPasswords.js
```

> Note: Locally generated random credentials from `backend/scripts/provisionPhcUser.js` remain git-ignored in `backend/PHC_CREDENTIALS.md` and are **not** committed.
