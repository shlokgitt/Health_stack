# PHC-to-PHC Medicine Transfer Workflow

## Product recommendation

This is a strong core feature: it turns a shortage recommendation into a human-coordinated, auditable transfer, while helping avoid stock-outs and medicine expiry. The partial-offer path is especially useful because a donor can help without promising more stock than it safely has. Use respectful language such as **Unable to fulfill** rather than a bare “Reject,” and require a reason when a request cannot be met.

This document is the product and implementation specification for the PHC-to-PHC transfer workflow. The core workflow is implemented across `db/transfer_collaboration_migration.sql`, `backend/services/transferWorkflow.js`, `backend/controllers/transferCollaborationController.js`, `backend/controllers/transferController.js`, `backend/services/integrationOutbox.js`, `frontend/src/components/Layout.jsx`, `frontend/src/pages/Dashboard.jsx`, and `frontend/src/pages/TransferCenter.jsx`. Live database migration and n8n/WhatsApp provider credentials remain environment-level deployment steps.

## Current state in this repository

- Operational stock, demand, batch, and lead-time values are simulated, as documented in `README.md`.
- `backend/controllers/transferController.js` currently creates, lists, approves, and rejects transfer proposals. Approval rechecks stock, batch/expiry constraints, locks inventory rows, updates the donor and recipient inventory and batch records, and commits the transfer in a database transaction.
- `db/schema.sql` stores the donor as `source_phc` and the recipient as `destination_phc`; the transfer status currently supports the proposal/approval/rejection flow.
- `frontend/src/pages/RecommendationsView.jsx` shows recommendations and proposed transfers, with Approve and Reject actions.
- There is no PHC inbox, conversation/event timeline, partial-offer state, or per-PHC transfer notification today. `GET /transfers` is authenticated but returns a global list.
- The repository’s generated PHC credential artifact is ignored by Git and marked sensitive. Do not copy its passwords into tracked documentation or source code.

## PRD

### Goal

Allow any PHC with an account to request a specific medicine quantity from another PHC, let the donor fulfill all or part of the request (or explain why it cannot), and let both facilities see the request’s progress. Apply inventory changes only once both sides have confirmed the final quantity.

### Primary users

- **Requester PHC:** has a shortage and asks a selected nearby PHC for a medicine quantity.
- **Donor PHC:** receives the request, checks its available stock, and approves, offers a smaller quantity, or states why it cannot help.
- **District/state administrator:** has an oversight role limited to their authorized jurisdiction; should not silently act as either PHC.

### Proposed v1 journey

1. The requester chooses a medicine, quantity, and donor PHC. Recommendations may suggest nearby donors using current shortage, surplus, distance, batch, and expiry data; the requester must see and confirm the selected donor and quantity.
2. The system validates the request against the latest data and creates an **Open** request. The donor sees an unread item in an in-app inbox with requester, medicine, requested amount/unit, distance, and relevant stock/expiry context.
3. The donor opens the item and can:
   - **Approve full quantity** if the full amount is still safely available.
   - **Offer partial quantity** with an optional explanation (for example, offer 25 of 50 units).
   - **Unable to fulfill**, with a required reason. This closes the request without changing inventory.
4. For a partial offer, the requester receives an inbox/dashboard update, reviews the offered amount and donor note, then accepts or declines the offer. If accepted, the donor gets a final confirmation action. No inventory changes occur before final approval.
5. On final approval, the backend revalidates stock and batch constraints and atomically applies the agreed quantity. Both PHCs see the approved status, final quantity, donor/recipient, medicine, and timestamp. The requester’s view must clearly say the donor approved the transfer.
6. Either party can add a bounded, auditable comment to the request thread. The requester may withdraw an open request; a finalized transfer cannot be edited or withdrawn.
7. After approval, the donor PHC admin assigns a delivery person by entering their WhatsApp number and confirming pickup time/window and pickup instructions. The system shows the destination facility and expected delivery window for confirmation before sending.
8. A delivery notification is sent only after the PHC admin confirms the assignment. It includes a transfer reference, pickup and delivery facility/location, medicine and agreed quantity/unit, relevant batch/expiry details, pickup/delivery time window, and a PHC contact for coordination. It must not include patient information.
9. The request moves through delivery states such as **Awaiting delivery assignment**, **Dispatch requested**, **Picked up**, **Delivered**, or **Delivery issue**. The requester PHC sees delivery progress; a PHC admin or an authenticated delivery confirmation can record completion or an issue.

### Status model

Use explicit request states and validate every transition server-side:

`open → partial_offered → requester_accepted → approved`

Other terminal paths: `unable_to_fulfill`, `requester_declined_offer`, `cancelled`, and `expired`. A full-quantity donor approval may transition directly from `open` to `approved`. Repeated or stale actions return a conflict and must not apply inventory twice.

Treat a partial offer as a structured offer, not just free text: it contains an integer quantity in the medicine’s inventory unit, the actor, timestamp, and optional note. Comments are supplementary and do not themselves approve a transfer.

Approval and delivery are separate milestones. After approval, use a delivery state such as:

`awaiting_assignment → dispatch_requested → picked_up → delivered`

with an exception state such as `delivery_issue`. A transfer must not be shown as physically delivered merely because the PHCs approved it or n8n sent a WhatsApp message.

### UX requirements

- Add an **Incoming requests** inbox entry with an unread count, latest activity, request status, and refresh/poll behavior.
- Add **Outgoing requests** so the requester can follow open, offered, approved, unable-to-fulfill, and expired requests.
- Open each request in a detail view with a chronological activity/comment thread and clear participant names.
- Show full and partial quantities prominently, including units; show the offered amount separately from the originally requested amount.
- After approval, allow the donor PHC admin to assign/update a delivery person's WhatsApp number, pickup/delivery time window, and instructions. Show a preview of the message before sending and display delivery-notification status and any provider failure.
- Show delivery progress separately from the approval status to both PHCs.
- Make the current recommendation flow create an explicit request rather than silently proposing a transfer.
- Use clear, respectful action labels and confirmation for final approval. Show actionable errors when stock changed or an offer is no longer valid.
- Support all active PHCs through data-driven lists and permissions; do not hardcode a fixed count of 24 into the workflow.

## Technical design

### Data and API

- Evolve the existing transfer model rather than create a second independent inventory-transfer implementation. Preserve the existing expiry-aware planning and transaction safeguards.
- Store request ownership explicitly (requester PHC, donor PHC, creator user, medicine, requested quantity, agreed quantity, status, timestamps, and any selected donor batch).
- Add an append-only transfer activity/event table for comments and structured events such as request creation, partial offer, requester acceptance, final approval, inability to fulfill, cancellation, expiry, delivery assignment, pickup, delivery, and delivery issue. Each event records actor user/PHC (or trusted integration identity) and server timestamp.
- Store delivery assignment separately from request discussion: normalized delivery-person phone number, assigning PHC user, pickup/dropoff details and time window, current delivery state, notification provider/message reference, and timestamps. Apply retention limits to the phone number and provider payloads.
- Add an outbox event for approved transfers and confirmed delivery assignments. n8n consumes or receives this event; it does not read arbitrary database tables or decide whether a transfer is approved.
- Add indexes for recipient/donor + status + updated time and for unread activity. Add constraints for positive quantities, valid states, and valid participant references.
- Suggested authenticated API surface:
  - `POST /transfers/requests` — create request.
  - `GET /transfers/inbox` and `GET /transfers/outbox` — return only requests visible to the signed-in PHC (or authorized admin scope).
  - `GET /transfers/:id` — request detail and activity, after participant authorization.
  - `POST /transfers/:id/offers`, `/accept-offer`, `/approve`, `/unable-to-fulfill`, `/cancel`, and `/comments` — explicit state transitions.
- Keep authorization and state checks in the backend, not in frontend visibility alone. Avoid returning the current global transfer list to ordinary PHC accounts.
- Initially use in-app inbox updates with refresh or modest polling. Do not require WebSockets or n8n for correctness.

### AI integration and responsible use

The repository already supports optional GroqCloud-generated English/Hindi explanations for deterministic transfer recommendations, with deterministic fallback text when the AI service is unavailable. Use this as the primary, visible AI feature for the hackathon rather than presenting ordinary workflow automation as AI.

- Show a concise **Why this match?** explanation on each suggested donor/request, grounded only in supplied facts such as shortage urgency, donor surplus above its safety floor, distance, expected demand, batch expiry, and projected waste avoided.
- Optionally summarize a long transfer activity thread or translate the explanation, but show the source events and retain the original text so PHC staff can verify the summary.
- Keep eligibility, stock arithmetic, quantity limits, expiry checks, permissions, state transitions, and inventory writes deterministic and server-validated. AI must never approve/decline a request, choose an unverified quantity, or trigger delivery.
- Use a strict structured prompt/output contract. Reject malformed or unsupported output, label generated text as AI-assisted, and fall back to a deterministic explanation without blocking the transfer workflow.
- Do not send passwords, tokens, patient data, or delivery-person phone numbers to the LLM. Use only the minimum synthetic/operational factors needed to explain a recommendation; avoid using names or exact locations if IDs and distance are sufficient.
- WhatsApp delivery instructions should be generated from a deterministic template using confirmed transfer fields. If translation is added, preserve medicine names, quantities, units, facilities, and timestamps exactly, and require a PHC admin to preview the result before sending.
- Demonstrate responsible use with a small evaluation set: explanations must match the underlying structured facts, never invent stock or urgency, remain understandable in supported languages, and degrade safely when the provider is unavailable. Show judges the inputs/factors, the AI-generated explanation, and the human approval step.

### Inventory consistency

- Final approval is the only point that changes inventory in v1.
- In one Postgres transaction: lock the request, donor/recipient inventory snapshots, and donor batch; verify the request is still in the expected state; recheck donor floor, recipient need/capacity, batch availability/expiry, and agreed quantity; apply donor decrement and recipient increment/batch entry; record inventory application and the approval event; commit.
- Roll back all changes on any failed check. Ensure two concurrent approvals cannot transfer the same stock, and a repeated request cannot apply inventory twice.
- Preserve the current rule that a transfer cannot exceed safe donor surplus or recipient capacity before expiry. Revalidate at approval because recommendations can become stale.
- Keep transfer approval distinct from delivery completion. For the simulated v1, record the agreed inventory transfer at final approval as the current implementation does, but show separate dispatch/delivery statuses. Before live deployment, decide whether inventory should be reserved on approval and moved between facilities only on dispatch/receipt; do not imply that a database balance proves physical delivery.

### Permissions and identity

- Each PHC account must map to exactly one authorized PHC identity for request actions.
- Only the requester PHC may create, comment on, accept/decline an offer, or cancel its request.
- Only the designated donor PHC may offer stock, approve, or state inability to fulfill.
- Administrators may view and intervene only within their assigned scope, with the intervention recorded as an auditable event.
- Authentication must be required for every inbox, request, comment, offer, and decision endpoint. Derive actor identity from the authenticated session; never trust a client-supplied PHC/user ID.

## Security and credential handling

- Do **not** commit a file containing all PHC usernames/passwords. Passwords are credentials even when the operational dataset is simulated; source control history is not a suitable secret store. The existing generated credentials file is Git-ignored for this reason.
- Keep the PHC provisioning workflow, but deliver generated passwords through a secure one-time channel or an approved secret-management process. Store only password hashes in Postgres. Never log passwords, session tokens, or full credential records.
- For judge demonstrations, provision two dedicated demo PHC accounts against synthetic data. If judges need public credentials, make only those dedicated demo credentials public and ensure the demo environment has no production data or production access. Reset demo data/accounts before a judging session as needed.
- Enforce participant-level authorization on every read and write. Test cross-PHC ID substitution, unauthorized comments, donor/requester role confusion, admin scope, and stale state transitions.
- Validate and length-limit comments; render them as escaped text, not HTML. Apply request/login rate limits and normal session expiry/revocation controls.
- Record an immutable audit trail for actor, action, state transition, quantity, and timestamp. Avoid placing sensitive patient data in comments or notifications.
- Treat user-facing notifications as status summaries, not authorization tokens. Do not include passwords or session links in them.
- Treat the delivery person's WhatsApp number as personal data: collect it only for an assigned delivery, confirm the PHC is authorized to provide it, restrict visibility to the participating PHCs and authorized admins, mask it in general lists, and avoid logging it or retaining raw WhatsApp payloads longer than needed.
- Keep WhatsApp provider credentials in n8n's encrypted credentials store, never in the repository or webhook payload. Authenticate app-to-n8n events, use idempotency keys and retries, and record send/failure status without duplicating dispatch messages. Provide a clear manual fallback if WhatsApp is unavailable.
- A delivery confirmation link, if used, must be short-lived, single-purpose, and non-guessable; it must not grant access to the PHC account or expose other transfers.

## Acceptance criteria

1. PHC A can request 50 units of a medicine from PHC B; only PHC B sees it in its incoming inbox, and PHC A sees it in outgoing requests.
2. PHC B approving all 50 applies exactly 50 units once, records the event, and PHC A sees the approved status and final quantity.
3. PHC B offering 25 of 50 does not change stock. PHC A accepting the 25 offer does not change stock until PHC B’s final approval. Final approval applies 25 only.
4. “Unable to fulfill” requires a reason, is displayed respectfully to PHC A, and never changes stock.
5. A third PHC cannot read or act on either party’s request. Client-supplied actor IDs cannot override session identity.
6. Invalid, stale, expired, over-stock, wrong-batch, or duplicate approvals fail without partial database changes.
7. Concurrent final approvals cannot double-decrement stock; terminal requests cannot be approved again.
8. Every comment and transition appears in chronological order with the correct actor and timestamp.
9. All active PHCs can use the flow through database-driven account/PHC mapping; no credential values are committed.
10. A delivery assignment cannot be sent before final approval. The WhatsApp message contains the confirmed facilities, medicine, quantity/unit, locations, and time window, but no patient data.
11. Message-provider failures are visible and retryable without creating duplicate delivery jobs. A message being sent never changes transfer approval or delivery-complete status.
12. Both PHCs can distinguish approved, dispatch requested, picked up, delivered, and delivery issue states; only authorized actors can update each state.
13. AI explanations are traceable to the recommendation's structured factors, clearly labeled, and never decide eligibility, quantity, approval, or delivery.
14. If the AI provider is unavailable or returns invalid output, a deterministic explanation is shown and all request/approval workflows remain usable.

## Test and rollout plan

1. Add unit tests for status transitions, quantity rules, comments, and expiry-aware planning.
2. Add API integration tests for participant permissions, offer/accept/final-approve, unable-to-fulfill, cancellation, stale requests, and concurrent/double approval.
3. Add a database-backed end-to-end test that verifies transfer rows, event history, batch balances, and inventory snapshots commit or roll back together.
4. Run the migration against a branch/staging copy of the synthetic database. Backfill existing `proposed`, `approved`, and `rejected` records to documented new states without losing their current audit context.
5. Deploy the backend migration/API before the frontend inbox. Seed two demo PHC users and a small repeatable synthetic scenario; verify both sides of full and partial flows.
6. Monitor failed transitions and inventory conflicts. Provide an admin-supported reset/reseed procedure for the demo environment, not an endpoint that lets public users reset shared state.

## n8n later

Add the n8n delivery workflow only after the in-app request lifecycle, permissions, and inventory transaction are stable:

1. The donor PHC admin records the delivery person's WhatsApp number, pickup/dropoff details, and time window against an already-approved transfer.
2. The app validates the assignment, shows the message preview, and records a dispatch-requested event plus an outbox event.
3. n8n receives the authenticated, deduplicated event and sends the delivery task through an approved WhatsApp Business provider using credentials stored in n8n.
4. n8n reports provider acceptance/failure through a signed callback or a narrow authenticated API. This updates notification status only; it does not approve the transfer or mark it delivered.
5. Delivery progress is recorded by an authorized PHC user or a secure, purpose-limited driver confirmation flow. Failed delivery is escalated to the PHCs for a human decision.

The message should contain the transfer reference, pickup and receiving facility names/locations, medicine, agreed quantity/unit, relevant batch/expiry details, confirmed time window, and an authorized PHC contact. Exclude patient data and unrelated inventory/account details. n8n may also send reminders or status summaries, but must not be the source of truth, mutate inventory directly, or approve transfers. Keep provider credentials in n8n's encrypted credential store, authenticate callbacks, deduplicate retries, and provide a manual fallback if WhatsApp is unavailable.

## Decisions to confirm before implementation

1. Should v1 target one donor PHC per request (recommended for clear ownership), or broadcast to several nearby PHCs? A broadcast needs offer selection and reservation rules to prevent multiple donors promising the same shortage.
2. For live operations, should approval reserve stock and update facility balances only on dispatch/receipt? The simulated v1 can preserve current approval-time inventory updates while keeping delivery status separate.
3. What is the canonical unit and allowed precision for each medicine? The current transfer logic expects positive integer quantities.
4. Which WhatsApp Business provider/account will be used, and what delivery states can it report? Until selected, keep the integration adapter/provider neutral.
5. What notification cadence is acceptable for the in-app inbox: manual refresh, 30–60 second polling, or a separately scoped realtime feature?
