import { useEffect, useMemo, useState } from "react";
import { getExpiryRisks } from "../services/api.js";
import { downloadCsv } from "../utils/csv.js";
import { StatCardsSkeleton, TableSkeleton } from "../components/Skeleton.jsx";
import { useDebounce } from "../hooks/useDebounce.js";

const RISK_STYLES = {
  EXPIRED: "bg-red-100 text-red-800",
  HIGH: "bg-orange-100 text-orange-800",
  MEDIUM: "bg-amber-100 text-amber-800",
  LOW: "bg-yellow-50 text-yellow-800",
  OK: "bg-emerald-50 text-emerald-700",
};

function RiskBadge({ level }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
        RISK_STYLES[level] || RISK_STYLES.OK
      }`}
    >
      {level}
    </span>
  );
}

function StatCard({ label, value, accent = "border-t-teal-600", textClass = "text-slate-900" }) {
  return (
    <div className={`rounded-xl border border-slate-200 border-t-4 bg-white p-4 shadow-card ${accent}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className={`mt-1.5 font-sans text-2xl font-bold tabular-nums tracking-tight ${textClass}`}>{value}</p>
    </div>
  );
}

export default function ExpiryView() {
  const [data, setData] = useState({ summary: null, batches: [] });
  const [riskFilter, setRiskFilter] = useState("AT_RISK");
  const [districtFilter, setDistrictFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        setError("");
        setData(await getExpiryRisks({ limit: 1000 }));
      } catch (err) {
        setError(
          err.response?.data?.error ||
            err.message ||
            "Failed to load expiry data"
        );
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const districts = useMemo(
    () =>
      [...new Set(data.batches.map((b) => b.district).filter(Boolean))].sort(),
    [data.batches]
  );

  const debouncedSearch = useDebounce(search, 250);
  const rows = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    return data.batches.filter((b) => {
      const matchesRisk =
        riskFilter === "ALL"
          ? true
          : riskFilter === "AT_RISK"
          ? b.risk_level !== "OK"
          : b.risk_level === riskFilter;
      const matchesDistrict = !districtFilter || b.district === districtFilter;
      const matchesSearch =
        !query ||
        b.phc_name?.toLowerCase().includes(query) ||
        b.medicine_name?.toLowerCase().includes(query) ||
        b.batch_no?.toLowerCase().includes(query) ||
        b.district?.toLowerCase().includes(query);
      return matchesRisk && matchesDistrict && matchesSearch;
    });
  }, [data.batches, riskFilter, districtFilter, debouncedSearch]);

  function exportCsv() {
    downloadCsv(
      `expiry-risk-${summary?.as_of_date || "latest"}.csv`,
      [
        { label: "PHC ID", key: "phc_id" },
        { label: "PHC Name", key: "phc_name" },
        { label: "District", key: "district" },
        { label: "State", key: "state" },
        { label: "Medicine", key: "medicine_name" },
        { label: "Batch", key: "batch_no" },
        { label: "Quantity", key: "quantity" },
        { label: "Unit", key: "unit" },
        { label: "Expiry Date", key: "expiry_date" },
        { label: "Days To Expiry", key: "days_to_expiry" },
        { label: "Daily Demand", key: "daily_demand" },
        { label: "Projected Waste", key: "projected_waste" },
        { label: "Risk Level", key: "risk_level" },
        { label: "Action", key: "action" },
      ],
      rows
    );
  }

  const summary = data.summary;

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Expiry intelligence
      </p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900">
        Medicines at risk of expiring unused
      </h1>
      <p className="mt-2 max-w-3xl text-sm text-slate-500">
        Each batch is projected with first-expired-first-out dispensing at the
        PHC&apos;s recent daily demand. Units that demand will not reach before
        the expiry date are projected waste.
        {summary?.as_of_date && ` Data as of ${summary.as_of_date}.`}
      </p>

      {summary && (
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Batches at risk" value={summary.batches_at_risk} accent="border-t-amber-500" textClass="text-amber-700" />
          <StatCard label="High risk" value={summary.high_risk_batches} accent="border-t-orange-500" textClass="text-orange-700" />
          <StatCard label="Already expired" value={summary.expired_batches} accent="border-t-rose-600" textClass="text-rose-700" />
          <StatCard label="Units projected to waste" value={summary.units_at_risk} accent="border-t-teal-600" textClass="text-teal-800" />
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search PHC, medicine or batch"
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm sm:max-w-xs"
        />
        <select
          value={districtFilter}
          onChange={(e) => setDistrictFilter(e.target.value)}
          aria-label="Filter expiry risk by district"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All districts</option>
          {districts.map((district) => (
            <option key={district} value={district}>
              {district}
            </option>
          ))}
        </select>
        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="AT_RISK">All at-risk</option>
          <option value="EXPIRED">Expired</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
          <option value="ALL">All batches</option>
        </select>
        <button
          type="button"
          disabled={rows.length === 0}
          onClick={exportCsv}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Export CSV
        </button>
      </div>

      {loading && (
        <div className="mt-6 space-y-4">
          {!summary && <StatCardsSkeleton count={4} />}
          <TableSkeleton rows={7} columns={8} />
        </div>
      )}
      {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

      {!loading && !error && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">PHC</th>
                <th className="px-4 py-3">Medicine / batch</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-4 py-3 text-right">Demand/day</th>
                <th className="px-4 py-3 text-right">Projected waste</th>
                <th className="px-4 py-3">Risk</th>
                <th className="px-4 py-3">Recommended action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No batches match this filter.
                  </td>
                </tr>
              )}
              {rows.map((b) => (
                <tr key={`${b.phc_id}-${b.batch_no}`} className="align-top">
                  <td className="px-4 py-3 font-medium text-slate-800">
                    {b.phc_name}
                    <div className="text-xs font-normal text-slate-400">{b.phc_id}</div>
                  </td>
                  <td className="px-4 py-3">
                    {b.medicine_name}
                    <div className="text-xs text-slate-400">{b.batch_no}</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {b.quantity} <span className="text-xs text-slate-400">{b.unit}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {b.expiry_date}
                    <div className="text-xs text-slate-400">
                      {b.days_to_expiry < 0
                        ? `${Math.abs(b.days_to_expiry)} days ago`
                        : `in ${b.days_to_expiry} days`}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">{b.daily_demand}</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    {b.projected_waste}
                    <div className="text-xs font-normal text-slate-400">{b.waste_pct}%</div>
                  </td>
                  <td className="px-4 py-3">
                    <RiskBadge level={b.risk_level} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{b.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}