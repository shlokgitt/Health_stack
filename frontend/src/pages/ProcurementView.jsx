import { useEffect, useMemo, useState } from "react";
import { getProcurement } from "../services/api.js";
import { downloadCsv } from "../utils/csv.js";
import { TableSkeleton } from "../components/Skeleton.jsx";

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
  const [districtFilter, setDistrictFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadProcurement();
  }, []);

  const districts = useMemo(
    () =>
      [...new Set(data.procurement.map((row) => row.district).filter(Boolean))].sort(),
    [data.procurement]
  );

  const visibleRows = useMemo(
    () =>
      districtFilter
        ? data.procurement.filter((row) => row.district === districtFilter)
        : data.procurement,
    [data.procurement, districtFilter]
  );

  const visibleTotalUnits = useMemo(
    () => visibleRows.reduce((sum, row) => sum + Number(row.order_quantity || 0), 0),
    [visibleRows]
  );

  function exportCsv() {
    downloadCsv(
      `procurement-plan-${data.as_of_date || "latest"}.csv`,
      [
        { label: "PHC ID", key: "phc_id" },
        { label: "PHC Name", key: "phc_name" },
        { label: "District", key: "district" },
        { label: "State", key: "state" },
        { label: "Medicine ID", key: "medicine_id" },
        { label: "Medicine", key: "medicine_name" },
        { label: "Unit", key: "unit" },
        { label: "Urgency", key: "risk_level" },
        { label: "Current Stock", key: "current_stock" },
        { label: "Safety Stock", key: "safety_stock" },
        { label: "Daily Demand", key: "avg_daily_consumption" },
        { label: "Lead Time Days", key: "lead_time_days" },
        { label: "Inbound Approved", key: "incoming_approved_qty" },
        { label: "Redistribution Covered", key: "redistribution_covered_qty" },
        { label: "Order Qty", key: "order_quantity" },
        { label: "Expected Arrival", key: "expected_arrival_date" },
      ],
      visibleRows
    );
  }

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
        <div className="flex flex-wrap gap-2">
          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            aria-label="Filter procurement by district"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
          >
            <option value="">All districts</option>
            {districts.map((district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={visibleRows.length === 0}
            onClick={exportCsv}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Export CSV
          </button>
          <button
            onClick={loadProcurement}
            className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Refresh plan
          </button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3">
        <Stat label="Medicines to order" value={visibleRows.length} accent="border-t-sky-600" textClass="text-sky-800" />
        <Stat label="Total units to order" value={visibleTotalUnits} accent="border-t-teal-600" textClass="text-teal-800" />
      </div>

      {loading && <TableSkeleton rows={7} columns={9} />}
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
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No orders are currently required.
                  </td>
                </tr>
              )}
              {visibleRows.map((row) => (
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

function Stat({ label, value, accent = "border-t-teal-600", textClass = "text-slate-900" }) {
  return (
    <div className={`rounded-xl border border-slate-200 border-t-4 bg-white p-4 shadow-card ${accent}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className={`mt-1.5 font-sans text-2xl font-bold tabular-nums tracking-tight ${textClass}`}>{value}</p>
    </div>
  );
}
