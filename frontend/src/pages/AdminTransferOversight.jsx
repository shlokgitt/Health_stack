import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { TableSkeleton } from "../components/Skeleton.jsx";
import {
  addAdminTransferComment,
  getAdminTransferDetail,
  getAdminTransfers,
  retryAdminOutbox,
} from "../services/api.js";

export default function AdminTransferOversight() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [transfers, setTransfers] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [attentionFilter, setAttentionFilter] = useState("");
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [adminNote, setAdminNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const scopeLabel = user?.assigned_district
    ? `${user.assigned_district}, ${user.assigned_state}`
    : user?.assigned_state || "All States";

  const refresh = useCallback(async () => {
    try {
      const data = await getAdminTransfers({
        status: statusFilter,
        attention: attentionFilter,
      });
      setTransfers(data.transfers || []);
      setError("");
    } catch (err) {
      setError(
        err.response?.data?.error || "Failed to load transfer oversight list"
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, attentionFilter]);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 30000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const linkedId = searchParams.get("transfer");
  useEffect(() => {
    if (!linkedId) return;
    const id = Number(linkedId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    getAdminTransferDetail(id)
      .then(setDetails)
      .catch((err) =>
        setError(err.response?.data?.error || "Unable to load transfer details")
      );
  }, [linkedId]);

  async function openDetail(transferId) {
    try {
      setError("");
      setDetails(await getAdminTransferDetail(transferId));
      setSearchParams({ transfer: String(transferId) }, { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || "Unable to load transfer details");
    }
  }

  function closeDetail() {
    setDetails(null);
    if (searchParams.has("transfer")) {
      const next = new URLSearchParams(searchParams);
      next.delete("transfer");
      setSearchParams(next, { replace: true });
    }
  }

  async function submitAdminNote() {
    if (!details || !adminNote.trim()) return;
    try {
      setBusy("note");
      setError("");
      setNotice("");
      await addAdminTransferComment(
        details.transfer.transfer_id,
        adminNote.trim()
      );
      setAdminNote("");
      setNotice("Admin escalation note recorded.");
      setDetails(await getAdminTransferDetail(details.transfer.transfer_id));
      await refresh();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to save admin note");
    } finally {
      setBusy("");
    }
  }

  async function handleRetryOutbox(outboxId) {
    try {
      setBusy(`retry-${outboxId}`);
      setError("");
      setNotice("");
      await retryAdminOutbox(outboxId);
      setNotice("Failed notification queued for retry.");
      if (details) {
        setDetails(await getAdminTransferDetail(details.transfer.transfer_id));
      }
      await refresh();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to retry notification");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold text-indigo-700">
            Transfer oversight · {scopeLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            PHC transfer monitoring
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Review every request in your jurisdiction, spot stalled negotiations
            or delivery issues, post audited escalation notes, and retry failed
            WhatsApp notifications.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
        >
          Refresh
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <select
          value={attentionFilter}
          onChange={(e) => setAttentionFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All attention states</option>
          <option value="open">Open requests</option>
          <option value="stalled">Stalled (&gt;24h)</option>
          <option value="delivery_issue">Delivery / notification issues</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="proposed">Proposed</option>
          <option value="partial_offered">Partial offered</option>
          <option value="requester_accepted">Requester accepted</option>
          <option value="approved">Approved</option>
          <option value="rejected">Unable to fulfill</option>
          <option value="offer_declined">Offer declined</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <span className="self-center text-xs text-slate-500">
          Showing {transfers.length} transfer{transfers.length === 1 ? "" : "s"}
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={6} columns={7} />
      ) : (
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Transfer</th>
              <th className="px-4 py-3">Route</th>
              <th className="px-4 py-3 text-right">Qty</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Delivery</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {transfers.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No transfers match this filter.
                </td>
              </tr>
            )}
            {transfers.map((t) => (
              <tr key={t.transfer_id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900">
                    #{t.transfer_id} · {t.medicine_name}
                  </p>
                  {t.is_stalled && (
                    <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Stalled &gt;24h
                    </span>
                  )}
                  {t.has_delivery_issue && (
                    <span className="ml-1 mt-1 inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                      Issue
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  <p className="font-medium text-slate-800">
                    {t.source_phc_name} → {t.destination_phc_name}
                  </p>
                  <p>
                    {t.source_district} → {t.destination_district}
                    {t.distance_km != null ? ` · ${t.distance_km} km` : ""}
                  </p>
                </td>
                <td className="px-4 py-3 text-right font-semibold">
                  {t.quantity} {t.unit}
                  {t.offered_quantity != null &&
                    t.offered_quantity !== t.requested_quantity && (
                      <p className="text-[11px] font-normal text-slate-500">
                        req {t.requested_quantity}
                      </p>
                    )}
                </td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                    {t.status.replaceAll("_", " ")}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {t.delivery_status
                    ? t.delivery_status.replaceAll("_", " ")
                    : "—"}
                  {(t.driver_name || t.delivery_within_hours) && (
                    <p className="text-[11px] text-slate-700">
                      {t.driver_name || "Assigned"}
                      {t.delivery_within_hours ? ` · ${t.delivery_within_hours}h` : ""}
                    </p>
                  )}
                  {t.notification_status && (
                    <p
                      className={
                        t.notification_status === "failed"
                          ? "font-semibold text-rose-700"
                          : "text-slate-400"
                      }
                    >
                      notify: {t.notification_status}
                    </p>
                  )}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                  {new Date(t.updated_at).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => openDetail(t.transfer_id)}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Open brief
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {details && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-slate-950/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-transfer-brief-title"
            className="mx-auto my-6 max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                  Admin Oversight Brief · #{details.transfer.transfer_id}
                </p>
                <h2
                  id="admin-transfer-brief-title"
                  className="mt-1 text-xl font-bold text-slate-900"
                >
                  {details.transfer.medicine_name} · {details.transfer.quantity}{" "}
                  {details.transfer.unit}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {details.transfer.source_phc_name} ({details.transfer.source_district})
                  {" → "}
                  {details.transfer.destination_phc_name} (
                  {details.transfer.destination_district})
                </p>
              </div>
              <button
                type="button"
                onClick={closeDetail}
                className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-100"
              >
                Close
              </button>
            </div>

            {details.delivery && (
              <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">
                    Delivery:{" "}
                    <span className="capitalize">
                      {details.delivery.status.replaceAll("_", " ")}
                    </span>
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold capitalize text-indigo-800 ring-1 ring-indigo-200">
                    Notification: {details.delivery.notification_status}
                  </span>
                </div>
                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  {details.delivery.driver_name && (
                    <div>
                      <dt className="font-medium text-slate-500">
                        Authorized Worker
                      </dt>
                      <dd className="font-semibold text-slate-900">
                        {details.delivery.driver_name}
                      </dd>
                    </div>
                  )}
                  {details.delivery.delivery_within_hours && (
                    <div>
                      <dt className="font-medium text-slate-500">
                        Delivery Deadline
                      </dt>
                      <dd className="font-semibold text-slate-900">
                        Within {details.delivery.delivery_within_hours} hour
                        {details.delivery.delivery_within_hours === 1 ? "" : "s"}
                      </dd>
                    </div>
                  )}
                  {details.delivery.driver_phone_masked && (
                    <div>
                      <dt className="font-medium text-slate-500">
                        Worker Mobile (Masked)
                      </dt>
                      <dd className="font-mono text-slate-800">
                        {details.delivery.driver_phone_masked}
                      </dd>
                    </div>
                  )}
                  {details.delivery.pickup_window_start &&
                    details.delivery.pickup_window_end && (
                      <div>
                        <dt className="font-medium text-slate-500">
                          Delivery Window
                        </dt>
                        <dd className="text-slate-800">
                          {new Date(
                            details.delivery.pickup_window_start
                          ).toLocaleString()}{" "}
                          –{" "}
                          {new Date(
                            details.delivery.pickup_window_end
                          ).toLocaleString()}
                        </dd>
                      </div>
                    )}
                  {details.delivery.instructions && (
                    <div className="sm:col-span-2">
                      <dt className="font-medium text-slate-500">
                        Pickup Instructions
                      </dt>
                      <dd className="whitespace-pre-wrap text-slate-800">
                        {details.delivery.instructions}
                      </dd>
                    </div>
                  )}
                </dl>
                {details.delivery.last_error && (
                  <p className="mt-2 text-xs font-medium text-rose-700">
                    {details.delivery.last_error}
                  </p>
                )}
              </div>
            )}

            {details.outbox?.some((o) => o.status === "failed") && (
              <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-4">
                {details.outbox
                  .filter((o) => o.status === "failed")
                  .map((o) => (
                    <div
                      key={o.outbox_id}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-rose-900">
                        Outbox #{o.outbox_id} failed ({o.attempts} attempts):{" "}
                        {o.last_error || "Unknown error"}
                      </span>
                      <button
                        type="button"
                        disabled={busy === `retry-${o.outbox_id}`}
                        onClick={() => handleRetryOutbox(o.outbox_id)}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                      >
                        Retry notification
                      </button>
                    </div>
                  ))}
              </div>
            )}

            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {details.events.map((event) => (
                <div
                  key={event.event_id}
                  className={`rounded-xl p-3 text-sm ${
                    event.event_type.startsWith("admin_")
                      ? "border border-indigo-200 bg-indigo-50/70"
                      : "bg-slate-50"
                  }`}
                >
                  <div className="flex justify-between gap-3">
                    <p className="font-semibold capitalize text-slate-800">
                      {event.event_type.replaceAll("_", " ")} ·{" "}
                      {event.actor_phc_name ||
                        event.actor_username ||
                        event.actor_phc_id ||
                        "System"}
                    </p>
                    <time className="shrink-0 text-xs text-slate-500">
                      {new Date(event.created_at).toLocaleString()}
                    </time>
                  </div>
                  {event.quantity && (
                    <p className="mt-1 text-xs text-slate-700">
                      Quantity: {event.quantity} {details.transfer.unit}
                    </p>
                  )}
                  {event.message && (
                    <p className="mt-1 whitespace-pre-wrap text-slate-700">
                      {event.message}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-4 flex gap-2">
              <input
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                maxLength={1000}
                placeholder="Add audited admin escalation note..."
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={!adminNote.trim() || busy === "note"}
                onClick={submitAdminNote}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Post note
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
