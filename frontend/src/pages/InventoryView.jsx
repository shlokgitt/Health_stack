import { useEffect, useMemo, useState } from "react";
import { getInventoryForPhc, getPhcs } from "../services/api.js";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useDebounce } from "../hooks/useDebounce.js";
import {
  DirectoryGridSkeleton,
  StatCardsSkeleton,
  TableSkeleton,
} from "../components/Skeleton.jsx";

export default function InventoryView() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isPhcUser = user?.role === "PHC";
  const isAdminUser = ["DISTRICT_ADMIN", "STATE_ADMIN"].includes(user?.role);
  const queryPhcId = searchParams.get("phc");
  const selectedPhcId = isPhcUser ? user?.phc_id : queryPhcId;
  const blockedOtherPhc =
    isPhcUser && queryPhcId && queryPhcId !== user?.phc_id;
  const [phcs, setPhcs] = useState([]);
  const [selectedPhc, setSelectedPhc] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        setLoading(true);
        setError("");

        if (blockedOtherPhc) {
          setSelectedPhc(null);
          setInventory([]);
          setError("You can only view inventory for your own PHC.");
          return;
        }

        const facilities = await getPhcs(true);
        if (!active) return;

        const scopedFacilities = isPhcUser
          ? facilities.filter((phc) => phc.phc_id === user?.phc_id)
          : isAdminUser && user?.assigned_state
            ? facilities.filter((phc) => {
                if (phc.state !== user.assigned_state) return false;
                if (
                  user.role === "DISTRICT_ADMIN" &&
                  user.assigned_district
                ) {
                  return phc.district === user.assigned_district;
                }
                return true;
              })
            : facilities;

        const orderedFacilities = [...scopedFacilities].sort(
          (a, b) => getPhcNumber(a.phc_id) - getPhcNumber(b.phc_id)
        );
        setPhcs(orderedFacilities);

        if (!selectedPhcId) {
          setSelectedPhc(null);
          setInventory([]);
          return;
        }

        const facility = orderedFacilities.find(
          (phc) => phc.phc_id === selectedPhcId
        );
        if (!facility) {
          throw new Error(
            isAdminUser
              ? "That PHC is outside your assigned jurisdiction."
              : "That PHC is not in the active inventory network."
          );
        }

        setSelectedPhc(facility);
        const stock = await getInventoryForPhc(selectedPhcId);
        if (active) setInventory(stock);
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.error ||
              err.message ||
              "Failed to load PHC inventory"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [
    selectedPhcId,
    refreshKey,
    blockedOtherPhc,
    isPhcUser,
    isAdminUser,
    user?.phc_id,
    user?.role,
    user?.assigned_state,
    user?.assigned_district,
  ]);

  const debouncedSearch = useDebounce(search, 250);
  const filteredPhcs = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    if (!query) return phcs;

    return phcs.filter(
      (phc) =>
        phc.phc_id?.toLowerCase().includes(query) ||
        phc.name?.toLowerCase().includes(query) ||
        phc.district?.toLowerCase().includes(query)
    );
  }, [phcs, debouncedSearch]);

  const critical = inventory.filter(
    (item) => item.risk_level === "CRITICAL"
  ).length;
  const warning = inventory.filter(
    (item) => item.risk_level === "WARNING"
  ).length;
  const lowRisk = inventory.filter(
    (item) => item.risk_level === "LOW_RISK"
  ).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      {selectedPhcId ? (
        <PhcInventory
          phc={selectedPhc}
          inventory={inventory}
          loading={loading}
          error={error}
          critical={critical}
          warning={warning}
          lowRisk={lowRisk}
          showBackLink={!isPhcUser}
          onRefresh={() => setRefreshKey((value) => value + 1)}
        />
      ) : (
        <PhcDirectory
          phcs={filteredPhcs}
          totalPhcs={phcs.length}
          search={search}
          loading={loading}
          error={error}
          onSearch={setSearch}
          onRefresh={() => setRefreshKey((value) => value + 1)}
        />
      )}
    </div>
  );
}

function PhcDirectory({
  phcs,
  totalPhcs,
  search,
  loading,
  error,
  onSearch,
  onRefresh,
}) {
  return (
    <>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-blue-600">
            Resource Monitoring
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Medicine Inventory
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Select a PHC to open its latest medicine stock in a new tab.
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Refresh
        </button>
      </div>

      <div className="mb-5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <input
          type="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Search PHC ID, name or district..."
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-100"
        />
        <p className="text-sm text-slate-500">
          Showing {phcs.length} of {totalPhcs} active PHCs
        </p>
      </div>

      {loading && <DirectoryGridSkeleton count={6} />}
      {error && !loading && <ErrorMessage error={error} />}

      {!loading && !error && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {phcs.map((phc, index) => (
            <a
              key={phc.phc_id}
              href={`/inventory?phc=${encodeURIComponent(phc.phc_id)}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${phc.name} inventory in a new tab`}
              className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-sm font-bold text-slate-600 group-hover:bg-blue-50 group-hover:text-blue-700">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-slate-900">
                  {phc.name}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {phc.phc_id} · {phc.district}
                </span>
              </span>
              <span className="text-sm font-semibold text-blue-700">
                Open ↗
              </span>
            </a>
          ))}
          {phcs.length === 0 && (
            <div className="col-span-full rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No PHCs match your search.
            </div>
          )}
        </div>
      )}
    </>
  );
}

function PhcInventory({
  phc,
  inventory,
  loading,
  error,
  critical,
  warning,
  lowRisk,
  showBackLink = true,
  onRefresh,
}) {
  return (
    <>
      {showBackLink && (
        <Link
          to="/inventory"
          className="mb-5 inline-flex text-sm font-medium text-blue-700 hover:text-blue-900"
        >
          ← All PHCs
        </Link>
      )}
      {!showBackLink && error && (
        <Link
          to="/inventory"
          className="mb-5 inline-flex text-sm font-medium text-blue-700 hover:text-blue-900"
        >
          ← View my PHC inventory
        </Link>
      )}

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-blue-600">
            {phc?.phc_id || "PHC inventory"}
            {phc?.district ? ` · ${phc.district}` : ""}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {phc?.name || "Medicine Stock"}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Latest recorded medicine stock for this PHC.
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Refresh
        </button>
      </div>

      {loading && (
        <div className="space-y-6">
          <StatCardsSkeleton count={3} className="sm:grid-cols-3" />
          <TableSkeleton rows={6} columns={6} />
        </div>
      )}
      {error && !loading && <ErrorMessage error={error} />}

      {!loading && !error && (
        <>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <InventoryStat
              label="Critical"
              value={critical}
              className="text-red-600"
            />
            <InventoryStat
              label="Warning"
              value={warning}
              className="text-amber-600"
            />
            <InventoryStat
              label="Low Risk"
              value={lowRisk}
              className="text-emerald-600"
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <TableHead>Medicine</TableHead>
                    <TableHead>Current Stock</TableHead>
                    <TableHead>Minimum</TableHead>
                    <TableHead>Daily Demand</TableHead>
                    <TableHead>Days Remaining</TableHead>
                    <TableHead>Risk</TableHead>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inventory.map((item) => (
                    <tr
                      key={`${item.phc_id}-${item.medicine_id}`}
                      className="hover:bg-slate-50"
                    >
                      <td className="px-4 py-4">
                        <p className="font-medium text-slate-900">
                          {item.medicine_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.medicine_id}
                        </p>
                      </td>
                      <td className="px-4 py-4 font-semibold text-slate-900">
                        {Number(item.current_stock).toLocaleString()} {item.unit}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {Number(item.minimum_stock).toLocaleString()} {item.unit}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {formatNumber(item.avg_daily_consumption)} {item.unit}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {formatNumber(item.days_remaining)}
                      </td>
                      <td className="px-4 py-4">
                        <RiskBadge risk={item.risk_level} />
                      </td>
                    </tr>
                  ))}
                  {inventory.length === 0 && (
                    <tr>
                      <td
                        colSpan="6"
                        className="px-4 py-10 text-center text-sm text-slate-500"
                      >
                        No medicine inventory is available for this PHC.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
              Showing {inventory.length} medicine records
            </div>
          </div>
        </>
      )}
    </>
  );
}

function getPhcNumber(phcId) {
  return Number(String(phcId).match(/\d+/)?.[0] || 0);
}

function formatNumber(value) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(1) : "—";
}

function LoadingMessage() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
      Loading inventory...
    </div>
  );
}

function ErrorMessage({ error }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
      <p className="font-semibold">Failed to load inventory</p>
      <p className="mt-1 text-sm">{error}</p>
    </div>
  );
}

function InventoryStat({ label, value, className }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className={`mt-1 text-2xl font-bold ${className}`}>{value}</p>
    </div>
  );
}

function TableHead({ children }) {
  return (
    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
      {children}
    </th>
  );
}

function RiskBadge({ risk }) {
  const config = {
    CRITICAL: "bg-red-50 text-red-700 ring-red-600/20",
    WARNING: "bg-amber-50 text-amber-700 ring-amber-600/20",
    LOW_RISK: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  };
  const label = {
    CRITICAL: "Critical",
    WARNING: "Warning",
    LOW_RISK: "Low Risk",
  };

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
        config[risk] || "bg-slate-100 text-slate-600 ring-slate-500/20"
      }`}
    >
      {label[risk] || risk || "Unknown"}
    </span>
  );
}
