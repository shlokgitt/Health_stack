import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import SiteFooter from "../components/SiteFooter.jsx";

const REPO_CREDENTIALS_URL =
  "https://github.com/shlokgitt/Health_stack/blob/main/DEMO_CREDENTIALS.md";

const DEMO_PHCS = [
  ["PHC001", "Amepur", "Allahabad", "Uttar Pradesh", "Low Amoxicillin (4d) · Surplus near-expiry ORS"],
  ["PHC002", "Badokher", "Allahabad", "Uttar Pradesh", "Over-stocked Insulin (medium expiry) · Expired Cough Syrup batch"],
  ["PHC003", "Asadia", "Allahabad", "Uttar Pradesh", "Surplus near-expiry Amoxicillin · Low ORS (4.5d)"],
  ["PHC004", "Thulma dhankesara", "Allahabad", "Uttar Pradesh", "Surplus near-expiry Paracetamol"],
  ["PHC005", "Gabhiya Sarai", "Pilibhit", "Uttar Pradesh", ""],
  ["PHC006", "Puranpur", "Pilibhit", "Uttar Pradesh", ""],
  ["PHC007", "Pareva baishya", "Pilibhit", "Uttar Pradesh", ""],
  ["PHC008", "Gajraula", "Pilibhit", "Uttar Pradesh", ""],
  ["PHC009", "Derwa", "Sant Ravidas Nagar", "Uttar Pradesh", ""],
  ["PHC010", "Semradh", "Sant Ravidas Nagar", "Uttar Pradesh", ""],
  ["PHC011", "Girdbargau", "Sant Ravidas Nagar", "Uttar Pradesh", ""],
  ["PHC012", "Durgaganj", "Sant Ravidas Nagar", "Uttar Pradesh", ""],
  ["PHC013", "Dadia", "Ajmer", "Rajasthan", ""],
  ["PHC014", "Banthali", "Ajmer", "Rajasthan", ""],
  ["PHC015", "Birkchiyawas", "Ajmer", "Rajasthan", ""],
  ["PHC016", "Shingawal", "Ajmer", "Rajasthan", ""],
  ["PHC017", "Kamkheda PHC", "Jhalawar", "Rajasthan", ""],
  ["PHC018", "City Dispensary Jhalawar", "Jhalawar", "Rajasthan", ""],
  ["PHC019", "Gehoon Kheri", "Jhalawar", "Rajasthan", ""],
  ["PHC020", "Harigarh PHC", "Jhalawar", "Rajasthan", ""],
  ["PHC021", "Sardargarh", "Rajsamand", "Rajasthan", ""],
  ["PHC022", "Pipli Acharyan", "Rajsamand", "Rajasthan", ""],
  ["PHC023", "Machind", "Rajsamand", "Rajasthan", ""],
  ["PHC024", "Agria", "Rajsamand", "Rajasthan", ""],
].map(([phcId, name, district, state, scenario]) => ({
  phcId,
  name,
  district,
  state,
  scenario,
  username: phcId.toLowerCase(),
  password: `Demo@${phcId.replace(/\D/g, "").padStart(3, "0")}`,
}));

const FEATURED_IDS = new Set(["PHC001", "PHC003", "PHC004"]);

export default function DemoCredentials() {
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || null;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return DEMO_PHCS;
    return DEMO_PHCS.filter(
      (item) =>
        item.phcId.toLowerCase().includes(query) ||
        item.name.toLowerCase().includes(query) ||
        item.district.toLowerCase().includes(query) ||
        item.state.toLowerCase().includes(query) ||
        item.username.toLowerCase().includes(query)
    );
  }, [search]);

  const featured = DEMO_PHCS.filter((item) => FEATURED_IDS.has(item.phcId));

  function copyValue(key, text) {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(key);
      window.setTimeout(() => setCopied(""), 1500);
    });
  }

  function useAccount(account) {
    navigate("/login", {
      state: {
        ...(from ? { from } : {}),
        prefill: {
          username: account.username,
          password: account.password,
        },
      },
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              to="/login"
              state={from ? { from } : undefined}
              className="text-sm font-medium text-indigo-700 hover:text-indigo-900"
            >
              ← Back to Sign in
            </Link>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              Demo PHC Credentials
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Use any of the 24 synthetic demo PHC accounts below to test the
              transfer workflow. Password pattern:{" "}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-semibold text-slate-900">
                Demo@&lt;3-digit number&gt;
              </code>
              .
            </p>
          </div>
          <a
            href={REPO_CREDENTIALS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100"
          >
            Open DEMO_CREDENTIALS.md in repo ↗
          </a>
        </header>

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Synthetic hackathon demo only:</strong> These accounts access
          simulated inventory and demand data. Do not enter real patient
          information or reuse these passwords in any production deployment.
        </div>

        <section>
          <h2 className="text-lg font-semibold text-slate-900">
            Recommended accounts for judges
          </h2>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {featured.map((account) => (
              <div
                key={account.phcId}
                className="flex flex-col justify-between rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                    {account.phcId} · {account.district}
                  </p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {account.name}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-slate-600">
                    {account.scenario}
                  </p>
                  <div className="mt-3 space-y-1 rounded-lg bg-slate-50 p-3 text-xs font-mono text-slate-800">
                    <p>Username: {account.username}</p>
                    <p>Password: {account.password}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => useAccount(account)}
                  className="mt-4 w-full rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
                >
                  Use {account.username}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-semibold text-slate-900">
              All 24 Active PHC Accounts
            </h2>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search PHC ID, name, district, or state..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:max-w-xs"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">PHC</th>
                  <th className="px-4 py-3">District / State</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Password</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((account) => (
                  <tr key={account.phcId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {account.name}
                      </p>
                      <p className="text-xs text-slate-500">{account.phcId}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {account.district}, {account.state}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => copyValue(`u-${account.phcId}`, account.username)}
                        className="rounded bg-slate-100 px-2 py-1 font-mono text-xs text-slate-900 hover:bg-slate-200"
                        title="Click to copy username"
                      >
                        {copied === `u-${account.phcId}` ? "Copied!" : account.username}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => copyValue(`p-${account.phcId}`, account.password)}
                        className="rounded bg-slate-100 px-2 py-1 font-mono text-xs text-slate-900 hover:bg-slate-200"
                        title="Click to copy password"
                      >
                        {copied === `p-${account.phcId}` ? "Copied!" : account.password}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => useAccount(account)}
                        className="rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                      >
                        Use account
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      No PHC accounts match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <div className="mt-8">
        <SiteFooter />
      </div>
    </div>
  );
}
