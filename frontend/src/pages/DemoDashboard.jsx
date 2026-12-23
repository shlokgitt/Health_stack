import { Link } from "react-router-dom";

const demoAlerts = [
  {
    facility: "Amepur",
    medicine: "Oral rehydration salts",
    stock: "Low stock",
    level: "Critical",
  },
  {
    facility: "Badokher",
    medicine: "Amoxicillin",
    stock: "Below target",
    level: "Warning",
  },
  {
    facility: "Asadia",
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
    <div className="space-y-8 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <section className="relative overflow-hidden rounded-2xl bg-white px-6 py-9 shadow-apple sm:px-12 sm:py-12 lg:rounded-[36px] lg:px-16 lg:py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full bg-indigo-50 blur-3xl"
        />
        <div className="relative max-w-4xl">
          <span className="inline-flex rounded-full bg-[#F5C2D8] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#1D1D1F]">
            Medicine Supply Intelligence
          </span>
          <h1 className="mt-6 max-w-4xl text-4xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-6xl lg:text-[80px] lg:leading-[1.05]">
            Keep Essential Medicines Moving.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
            Spot shortages early, understand local risk, and help health teams
            coordinate the right response before stock runs out.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to="/login"
              className="rounded-full bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Sign in as an official
            </Link>
            <a
              href="#demo-overview"
              className="rounded-full px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Explore the demo
            </a>
          </div>
        </div>
      </section>

      <div className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-blue-900">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-blue-700">
          i
        </span>
        <div>
          <p className="font-semibold">Public demo · sample data only</p>
          <p className="mt-1 text-blue-800">
            PHC names match real facilities. The displayed figures, alert
            levels, and stock details are illustrative, not live records.
          </p>
        </div>
      </div>

      <section id="demo-overview" className="scroll-mt-40">
        <div className="mb-5">
          <p className="text-sm font-semibold text-indigo-700">
            At a Glance
          </p>
          <p className="mt-1 text-sm text-slate-500">
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            A Clearer View Of Medicine Availability.
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {demoMetrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-apple sm:p-6"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {metric.label}
              </p>
              <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
                {metric.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{metric.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              Sample stock alerts
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Illustrative alerts shown against real PHC names.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {demoAlerts.map((alert) => (
              <div
                key={`${alert.facility}-${alert.medicine}`}
                className="flex flex-col justify-between gap-3 p-5 transition hover:bg-slate-50 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-medium text-slate-900">{alert.facility}</p>
                  <p className="mt-1 text-sm text-slate-500">{alert.medicine}</p>
                </div>
                <div className="sm:text-right">
                  <p
                    className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                      alert.level === "Critical"
                        ? "bg-red-50 text-red-700"
                        : "bg-amber-50 text-amber-700"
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

        <section className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5 shadow-sm sm:p-7">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Official tools
          </p>
          <h2 className="mt-2 text-lg font-bold text-slate-900">
            Continue to operational workflows
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            The resilience map is public. Facility inventory, recommendations,
            procurement, and transfer actions require an authorized account.
          </p>
          <div className="mt-5 space-y-2">
            <OfficialToolLink to="/map" title="Resilience map" action="Public view →" />
            <OfficialToolLink to="/inventory" title="Inventory and alerts" />
            <OfficialToolLink to="/recommendations" title="Recommendations" />
            <OfficialToolLink to="/procurement" title="Procurement and transfers" />
          </div>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-full bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            Sign in as an official
          </Link>
        </section>
      </div>
    </div>
  );
}

function OfficialToolLink({ to, title, action = "Sign in required →" }) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-indigo-200 hover:bg-white hover:shadow-sm"
    >
      <span>{title}</span>
      <span className="text-slate-400">{action}</span>
    </Link>
  );
}
