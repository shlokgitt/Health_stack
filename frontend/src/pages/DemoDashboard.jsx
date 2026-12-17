import { Link } from "react-router-dom";

const demoAlerts = [
  {
    facility: "North Valley Health Centre",
    medicine: "Oral rehydration salts",
    stock: "Low stock",
    level: "Critical",
  },
  {
    facility: "Riverside Primary Care",
    medicine: "Amoxicillin",
    stock: "Below target",
    level: "Warning",
  },
  {
    facility: "Central Community Clinic",
    medicine: "Paracetamol",
    stock: "Near minimum",
    level: "Warning",
  },
];

const demoMetrics = [
  { label: "Health centres", value: "42", detail: "Across the demo network" },
  { label: "Active facilities", value: "38", detail: "Illustrative coverage" },
  { label: "Stock alerts", value: "12", detail: "Across sample medicines" },
  { label: "Critical alerts", value: "3", detail: "For demonstration only" },
];

export default function DemoDashboard() {
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
        <p className="font-semibold">Public demo — sample data only</p>
        <p className="mt-1 text-blue-800">
          Explore the dashboard without signing in. These figures and facility
          names are illustrative and are not live health records.
        </p>
      </div>

      <div className="mb-8">
        <p className="text-sm font-medium text-emerald-600">
          Medicine Supply Intelligence
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Health Help Dashboard
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
          See how early warning signals can help health teams spot medicine
          shortages and coordinate redistribution before they become critical.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {demoMetrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              {metric.label}
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {metric.value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{metric.detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Sample stock alerts</h2>
            <p className="mt-1 text-xs text-slate-500">
              Fictional examples to demonstrate how risks are surfaced.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {demoAlerts.map((alert) => (
              <div
                key={`${alert.facility}-${alert.medicine}`}
                className="flex flex-col justify-between gap-2 p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-medium text-slate-900">{alert.facility}</p>
                  <p className="mt-1 text-sm text-slate-500">{alert.medicine}</p>
                </div>
                <div className="sm:text-right">
                  <p
                    className={`text-sm font-semibold ${
                      alert.level === "Critical"
                        ? "text-red-600"
                        : "text-amber-600"
                    }`}
                  >
                    {alert.level}
                  </p>
                  <p className="text-xs text-slate-500">{alert.stock}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">
            Official tools
          </p>
          <h2 className="mt-2 text-lg font-bold text-slate-900">
            Continue to operational workflows
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Maps, facility inventory, recommendations, procurement, and
            transfer actions require an authorized account.
          </p>
          <div className="mt-5 space-y-3">
            <OfficialToolLink to="/map" title="Resilience map" />
            <OfficialToolLink to="/inventory" title="Inventory and alerts" />
            <OfficialToolLink to="/recommendations" title="Recommendations" />
            <OfficialToolLink to="/procurement" title="Procurement and transfers" />
          </div>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
          >
            Sign in as an official
          </Link>
        </section>
      </div>
    </div>
  );
}

function OfficialToolLink({ to, title }) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
    >
      <span>{title}</span>
      <span className="text-slate-400">Sign in required →</span>
    </Link>
  );
}
