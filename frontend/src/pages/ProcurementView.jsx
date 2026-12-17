import { useEffect, useState } from "react";
import { getProcurement } from "../services/api.js";

const RISK_STYLES = {
  CRITICAL: "bg-red-100 text-red-800",
  HIGH: "bg-orange-100 text-orange-800",
  WARNING: "bg-amber-100 text-amber-800",
  LOW: "bg-emerald-100 text-emerald-800",
};

export default function ProcurementView() {
  const [data, setData] = useState({
    as_of_date: null,
    count: 0,
    total_order_units: 0,
    procurement: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadProcurement();
  }, []);

  async function loadProcurement() {
    try {
      setLoading(true);
      setError("");
      setData(await getProcurement());
    } catch (err) {
      setError(
        err.response?.data?.error ||
          err.message ||
          "Failed to load procurement plan"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">
            Intelligent procurement
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Procurement plan
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            Orders cover forecast demand over supplier lead time plus a
            {` ${data.review_period_days || 7}-day `}review period. Minimum
            stock is used as the safety-stock buffer; approved inbound stock
            and proposed redistributions reduce the order quantity.
            {data.as_of_date && ` Data as of ${data.as_of_date}.`}
          </p>
        </div>
        <button
          onClick={loadProcurement}
          className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Refresh plan
        </button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3">
        <Stat label="Medicines to order" value={data.count} />
        <Stat label="Total units to order" value={data.total_order_units} />
      </div>

      {loading && <p className="text-sm text-slate-500">Loading plan...</p>}
      {error && <p className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}

      {!loading && !error && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">PHC / medicine</th>
                <th className="px-4 py-3">Urgency</th>
                <th className="px-4 py-3 text-right">Stock / safety</th>
                <th className="px-4 py-3 text-right">Demand/day</th>
                <th className="px-4 py-3 text-right">Lead time</th>
                <th className="px-4 py-3">Expected arrival</th>
                <th className="px-4 py-3 text-right">Inbound</th>
                <th className="px-4 py-3 text-right">Redistribution</th>
                <th className="px-4 py-3 text-right">Order qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.procurement.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No orders are currently required.
                  </td>
                </tr>
              )}
              {data.procurement.map((row) => (
                <tr key={`${row.phc_id}-${row.medicine_id}`} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{row.phc_name}</p>
                    <p className="text-xs text-slate-500">
                      {row.phc_id} · {row.district}
                    </p>
                    <p className="mt-2 font-medium text-slate-800">
                      {row.medicine_name}
                    </p>
                    <p className="text-xs text-slate-400">{row.medicine_id}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        RISK_STYLES[row.risk_level] || RISK_STYLES.LOW
                      }`}
                    >
                      {row.risk_level}
                    </span>
                    <p className="mt-2 text-xs text-slate-500">
                      {row.days_remaining == null
                        ? "No recent demand"
                        : `${row.days_remaining} days remaining`}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.current_stock} / {row.safety_stock}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.avg_daily_consumption}
                    <p className="text-xs text-slate-400">
                      {row.demand_source === "xgboost" ? "forecast" : "30-day avg"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.lead_time_days} days
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {row.expected_arrival_date}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.incoming_approved_qty}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.redistribution_covered_qty}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900">
                    {row.order_quantity} {row.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
    </div>
  );
}
