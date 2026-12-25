import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  getDashboardSummary,
  getTransferNotifications,
} from "../services/api.js";
import { DashboardSkeleton } from "../components/Skeleton.jsx";

export default function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [notifications, setNotifications] = useState({
    action_count: 0,
    notifications: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const requests = [getDashboardSummary()];
    if (user?.role === "PHC") {
      requests.push(
        getTransferNotifications().catch(() => ({
          action_count: 0,
          notifications: [],
        }))
      );
    }

    Promise.all(requests)
      .then(([summaryData, notificationData]) => {
        if (!active) return;
        setSummary(summaryData);
        if (notificationData) setNotifications(notificationData);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err.response?.data?.error ||
            err.message ||
            "Failed to load dashboard"
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="p-6 sm:p-8">
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
          <p className="font-semibold">
            Dashboard unavailable
          </p>

          <p className="mt-1 text-sm">
            {error}. Make sure the backend and database
            are running.
          </p>
        </div>
      </div>
    );
  }

  const criticalAlerts = summary.critical_alerts;

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <p className="text-sm font-medium text-emerald-600">
          National Overview
        </p>

        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Health Help Dashboard
        </h1>

        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
          Monitor primary health centres, medicine inventory
          risk and redistribution opportunities before
          shortages become critical.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="PHCs"
          value={summary.phc_count}
          description="Reference network"
          tone="sky"
        />

        <StatCard
          label="Active PHCs"
          value={summary.active_phc_count}
          description="Operational demo layer"
          tone="teal"
        />

        <StatCard
          label="Active Alerts"
          value={summary.active_alert_count}
          description="Inventory threshold alerts"
          tone="amber"
        />

        <StatCard
          label="Critical"
          value={summary.critical_alert_count}
          description="Immediate attention"
          tone="rose"
        />
      </div>

      {user?.role === "PHC" && (
        <MessagesCard
          actionCount={notifications.action_count}
          items={notifications.notifications}
        />
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">
                Critical Alerts
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Facilities where stock has reached or fallen
                below the minimum threshold.
              </p>
            </div>

            <Link
              to="/inventory"
              className="text-xs font-semibold text-slate-700 hover:text-slate-900"
            >
              View inventory →
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {criticalAlerts.length === 0 && (
              <div className="p-8 text-center text-sm text-slate-500">
                No critical alerts right now.
              </div>
            )}

            {criticalAlerts.map(
              (alert, index) => (
                <div
                  key={`${alert.phc_id}-${alert.medicine_id}-${index}`}
                  className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {alert.phc_name}
                    </p>

                    <p className="mt-1 text-sm text-slate-500">
                      {alert.medicine_name}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-sm font-bold text-red-600">
                      {alert.current_stock} units
                    </p>

                    <p className="text-xs text-slate-500">
                      Minimum: {alert.minimum_stock}
                    </p>
                  </div>
                </div>
              )
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">
            Resilience Actions
          </p>

          <h2 className="mt-2 text-lg font-bold text-slate-900">
            Move from detection to action
          </h2>

          <p className="mt-2 text-sm leading-6 text-slate-500">
            Use the operational tools to identify where
            shortages are occurring and find nearby facilities
            with surplus stock.
          </p>

          <div className="mt-5 space-y-3">
            <ActionLink
              to="/map"
              title="Open Resilience Map"
              description="See PHCs geographically"
            />

            <ActionLink
              to="/inventory"
              title="Inspect Inventory"
              description="Review medicine stock levels"
            />

            <ActionLink
              to="/transfers"
              title="Open Transfer Center"
              description="Request stock, review messages & approve"
            />

            <ActionLink
              to="/recommendations"
              title="View Recommendations"
              description="Find redistribution opportunities"
            />
          </div>
        </section>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-amber-100 bg-amber-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
            Warning
          </p>

          <p className="mt-2 text-2xl font-bold text-amber-700">
            {summary.warning_alert_count}
          </p>

          <p className="mt-1 text-sm text-amber-800/70">
            medicine records currently within the warning
            threshold.
          </p>
        </div>

        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">
            System Status
          </p>

          <p className="mt-2 text-lg font-bold text-emerald-700">
            Monitoring Active
          </p>

          <p className="mt-1 text-sm text-emerald-800/70">
            Inventory and alert endpoints are connected to
            the backend.
          </p>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, description, tone = "teal" }) {
  const styles = {
    teal: {
      card: "border-slate-200 border-t-4 border-t-teal-600 bg-white",
      text: "text-teal-800",
    },
    sky: {
      card: "border-slate-200 border-t-4 border-t-sky-600 bg-white",
      text: "text-sky-800",
    },
    amber: {
      card: "border-slate-200 border-t-4 border-t-amber-500 bg-white",
      text: "text-amber-700",
    },
    rose: {
      card: "border-rose-200 border-t-4 border-t-rose-600 bg-rose-50/70",
      text: "text-rose-700",
    },
  };
  const active = styles[tone] || styles.teal;

  return (
    <div className={`rounded-xl border p-4 shadow-card ${active.card}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>

      <p className={`mt-2 font-sans text-2xl font-bold tabular-nums tracking-tight ${active.text}`}>
        {value}
      </p>

      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}

function MessagesCard({ actionCount, items }) {
  const visible = items.slice(0, 6);

  return (
    <section className="mt-8 overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-100 bg-gradient-to-r from-teal-700 to-sky-700 px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-white">
              Messages &amp; Transfer Requests
              {actionCount > 0 && (
                <span className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-slate-950">
                  {actionCount}
                </span>
              )}
            </h2>
            <p className="mt-0.5 text-xs text-teal-100">
              Click any message to open the full request brief, approve, offer a partial quantity, or reply.
            </p>
          </div>
        </div>

        <Link
          to="/transfers"
          className="rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur transition hover:bg-white/25"
        >
          Open Transfer Center →
        </Link>
      </div>

      <div className="divide-y divide-slate-100">
        {visible.length === 0 && (
          <div className="p-6 text-center text-sm text-slate-500">
            No transfer messages yet. Request medicine or post surplus stock in the Transfer Center.
          </div>
        )}

        {visible.map((item) => {
          const isApproved = item.category === "approved";
          const isAction = item.requires_action;
          const badge =
            item.role === "donor"
              ? item.destination_phc
              : item.source_phc;

          return (
            <Link
              key={item.transfer_id}
              to={`/transfers?transfer=${item.transfer_id}`}
              className={`flex items-start gap-4 px-5 py-4 transition hover:bg-slate-50 ${
                isAction
                  ? "bg-indigo-50/30"
                  : isApproved
                    ? "bg-emerald-50/30"
                    : ""
              }`}
            >
              <span
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isAction
                    ? "bg-indigo-600 text-white"
                    : isApproved
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 text-slate-700"
                }`}
              >
                {badge.replace("PHC", "P")}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    {isAction && (
                      <span
                        aria-label="Action needed"
                        className="h-2 w-2 rounded-full bg-rose-500"
                      />
                    )}
                    {item.headline}
                  </p>
                  <time className="shrink-0 text-xs text-slate-400">
                    {new Date(item.latest_event_at || item.updated_at).toLocaleString()}
                  </time>
                </div>
                <p className="mt-1 text-sm text-slate-600">{item.summary}</p>
                {item.latest_event_message &&
                  item.latest_event_type === "comment" && (
                    <p className="mt-1 truncate text-xs text-slate-500">
                      Latest comment: &ldquo;{item.latest_event_message}&rdquo;
                    </p>
                  )}
              </div>

              <span className="shrink-0 self-center text-xs font-semibold text-indigo-700">
                Open →
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function ActionLink({
  to,
  title,
  description,
}) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between rounded-xl border border-slate-200 p-4 transition hover:border-slate-300 hover:bg-slate-50"
    >
      <div>
        <p className="text-sm font-semibold text-slate-900">
          {title}
        </p>

        <p className="mt-1 text-xs text-slate-500">
          {description}
        </p>
      </div>

      <span className="text-slate-400">→</span>
    </Link>
  );
}