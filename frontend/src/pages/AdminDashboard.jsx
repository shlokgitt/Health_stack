import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getAdminOutbox,
  getAdminOverview,
  getAdminTransfers,
  retryAdminOutbox,
} from "../services/api.js";
import { AdminDashboardSkeleton } from "../components/Skeleton.jsx";

export default function AdminDashboard() {
  const [overview, setOverview] = useState(null);
  const [attentionTransfers, setAttentionTransfers] = useState([]);
  const [outboxEvents, setOutboxEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retrying, setRetrying] = useState(null);

  const load = useCallback(async () => {
    try {
      setError("");
      const [overviewData, openData, outboxData] = await Promise.all([
        getAdminOverview(),
        getAdminTransfers(),
        getAdminOutbox(),
      ]);
      setOverview(overviewData);
      const flagged = (openData.transfers || []).filter(
        (t) =>
          t.is_stalled ||
          t.has_delivery_issue ||
          ["proposed", "partial_offered", "requester_accepted"].includes(
            t.status
          )
      );
      setAttentionTransfers(flagged.slice(0, 8));
      setOutboxEvents((outboxData.events || []).slice(0, 8));
    } catch (err) {
      setError(
        err.response?.data?.error ||
          err.message ||
          "Failed to load administrator overview"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 30000);
    return () => window.clearInterval(id);
  }, [load]);

  async function handleRetry(outboxId) {
    try {
      setRetrying(outboxId);
      setError("");
      setNotice("");
      await retryAdminOutbox(outboxId);
      setNotice("Notification queued for retry.");
      await load();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to retry notification");
    } finally {
      setRetrying(null);
    }
  }

  if (loading) {
    return <AdminDashboardSkeleton />;
  }

  if (error && !overview) {
    return (
      <div className="p-6 sm:p-8">
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
          <p className="font-semibold">Control tower unavailable</p>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  const { scope, kpis, outbox, districts, as_of_date } = overview;

  return (
    <div className="space-y-8 p-4 sm:p-6 lg:p-8">
      <header
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
          event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
        }}
        className="hero-spotlight hero-spotlight-dark flex flex-col justify-between gap-4 rounded-2xl border border-[#1E4F39] bg-[#143D2B] p-6 text-[#FBF8F1] shadow-card sm:flex-row sm:items-end"
      >
        <div className="relative">
          <span className="inline-flex rounded-full border border-[#D49A2A]/40 bg-[#D49A2A]/15 px-3 py-1 text-xs font-semibold text-[#F4D996]">
            {scope.role === "DISTRICT_ADMIN" ? "District Admin" : "State Admin"}
            {" · "}
            {scope.label}
          </span>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[#FBF8F1]">
            Supply Resilience Control Tower
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-[#D6E2DB]">
            Monitor stock-out hotspots, near-expiry waste, stalled PHC transfers,
            and WhatsApp/n8n delivery notifications across your jurisdiction.
            {as_of_date ? ` Data as of ${as_of_date}.` : ""}
          </p>
        </div>
        <div className="relative flex flex-wrap gap-2">
          <button
            type="button"
            onClick={load}
            className="rounded-full border border-[#FBF8F1]/30 bg-transparent px-4 py-2 text-sm font-semibold text-[#FBF8F1] transition hover:bg-[#FBF8F1]/10"
          >
            Refresh
          </button>
          <Link
            to="/transfers"
            className="rounded-full bg-[#D49A2A] px-4 py-2 text-sm font-semibold text-[#13221A] transition hover:bg-[#E2AD42]"
          >
            Transfer oversight →
          </Link>
        </div>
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="PHCs in scope"
          value={kpis.active_phc_count}
          detail="Active operational centres"
        />
        <KpiCard
          label="Critical alerts"
          value={kpis.critical_alert_count}
          detail={`${kpis.warning_alert_count} warning alerts`}
          tone={kpis.critical_alert_count > 0 ? "danger" : "normal"}
        />
        <KpiCard
          label="Open / stalled"
          value={kpis.open_transfer_count}
          detail={`${kpis.stalled_transfer_count} stalled (>24h)`}
          tone={kpis.stalled_transfer_count > 0 ? "warning" : "normal"}
        />
        <KpiCard
          label="Waste avoided"
          value={kpis.waste_avoided_units}
          detail={`${kpis.projected_waste_units} units still at risk`}
          tone="success"
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">
              District hotspot breakdown
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Sorted by stalled transfers, delivery issues, and critical stock-out alerts.
            </p>
          </div>
          <div className="flex gap-3 text-xs font-semibold text-indigo-700">
            <Link to="/expiry" className="hover:underline">
              Expiry report →
            </Link>
            <Link to="/procurement" className="hover:underline">
              Procurement plan →
            </Link>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">District</th>
                <th className="px-4 py-3 text-right">PHCs</th>
                <th className="px-4 py-3 text-right">Critical</th>
                <th className="px-4 py-3 text-right">Warning</th>
                <th className="px-4 py-3 text-right">Projected waste</th>
                <th className="px-4 py-3 text-right">Open transfers</th>
                <th className="px-4 py-3 text-right">Stalled / Issues</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {districts.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No active facilities found in your assigned scope.
                  </td>
                </tr>
              )}
              {districts.map((d) => (
                <tr key={`${d.state}-${d.district}`} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{d.district}</p>
                    <p className="text-xs text-slate-500">{d.state}</p>
                  </td>
                  <td className="px-4 py-3 text-right">{d.phc_count}</td>
                  <td className="px-4 py-3 text-right font-semibold text-red-600">
                    {d.critical_alerts}
                  </td>
                  <td className="px-4 py-3 text-right text-amber-700">
                    {d.warning_alerts}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {d.projected_waste_units}
                  </td>
                  <td className="px-4 py-3 text-right">{d.open_transfers}</td>
                  <td className="px-4 py-3 text-right">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        d.stalled_transfers + d.delivery_issues > 0
                          ? "bg-rose-100 text-rose-800"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {d.stalled_transfers} stalled · {d.delivery_issues} issues
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">
                Transfers needing oversight
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Open, stalled, or delivery-issue requests in your scope.
              </p>
            </div>
            <Link
              to="/transfers"
              className="text-xs font-semibold text-indigo-700 hover:underline"
            >
              View all →
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {attentionTransfers.length === 0 && (
              <p className="p-6 text-center text-sm text-slate-500">
                All transfers are moving normally.
              </p>
            )}
            {attentionTransfers.map((t) => (
              <Link
                key={t.transfer_id}
                to={`/transfers?transfer=${t.transfer_id}`}
                className="flex items-start justify-between gap-3 px-5 py-4 transition hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    #{t.transfer_id} · {t.medicine_name} ({t.quantity} {t.unit})
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-600">
                    {t.source_phc_name} → {t.destination_phc_name}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {t.has_delivery_issue && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                      Delivery issue
                    </span>
                  )}
                  {t.is_stalled && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Stalled &gt;24h
                    </span>
                  )}
                  {!t.has_delivery_issue && !t.is_stalled && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-700">
                      {t.status.replaceAll("_", " ")}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">
              WhatsApp / n8n outbox monitor
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {outbox.pending} pending · {outbox.processing} processing ·{" "}
              {outbox.sent} sent · {outbox.failed} failed
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {outboxEvents.length === 0 && (
              <p className="p-6 text-center text-sm text-slate-500">
                No delivery notifications have been queued yet.
              </p>
            )}
            {outboxEvents.map((event) => (
              <div
                key={event.outbox_id}
                className="flex items-start justify-between gap-3 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    Transfer #{event.transfer_id} · {event.medicine_name}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-600">
                    {event.source_phc_name} → {event.destination_phc_name} ·{" "}
                    {event.attempts} attempt{event.attempts === 1 ? "" : "s"}
                  </p>
                  {event.last_error && (
                    <p className="mt-1 text-xs text-rose-700">
                      {event.last_error}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                      event.status === "sent"
                        ? "bg-emerald-100 text-emerald-800"
                        : event.status === "failed"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {event.status}
                  </span>
                  {event.status === "failed" && (
                    <button
                      type="button"
                      disabled={retrying === event.outbox_id}
                      onClick={() => handleRetry(event.outbox_id)}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      {retrying === event.outbox_id ? "Queuing..." : "Retry"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function KpiCard({ label, value, detail, tone = "normal" }) {
  const styles = {
    danger: "border-rose-200 border-t-4 border-t-rose-600 bg-rose-50/70",
    warning: "border-amber-200 border-t-4 border-t-amber-500 bg-amber-50/70",
    success: "border-emerald-200 border-t-4 border-t-emerald-600 bg-emerald-50/70",
    normal: "border-slate-200 border-t-4 border-t-teal-600 bg-white",
  };
  const valueStyles = {
    danger: "text-rose-700",
    warning: "text-amber-700",
    success: "text-emerald-700",
    normal: "text-teal-800",
  };

  return (
    <div className={`rounded-xl border p-4 shadow-card sm:p-5 ${styles[tone]}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className={`mt-2 font-sans text-2xl font-bold tabular-nums tracking-tight ${valueStyles[tone]}`}>
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-600">{detail}</p>
    </div>
  );
}
