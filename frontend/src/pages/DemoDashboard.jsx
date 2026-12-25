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
  {
    label: "Health centres",
    value: "24",
    detail: "Active pilot network",
    accent: "border-t-teal-600",
    valueClass: "text-teal-800",
    badgeClass: "bg-teal-50 text-teal-700",
  },
  {
    label: "States covered",
    value: "2",
    detail: "UP & Rajasthan districts",
    accent: "border-t-sky-600",
    valueClass: "text-sky-800",
    badgeClass: "bg-sky-50 text-sky-700",
  },
  {
    label: "Sample stock alerts",
    value: "12",
    detail: "Warning threshold",
    accent: "border-t-amber-500",
    valueClass: "text-amber-700",
    badgeClass: "bg-amber-50 text-amber-700",
  },
  {
    label: "Critical alerts",
    value: "3",
    detail: "For demonstration only",
    accent: "border-t-rose-600",
    valueClass: "text-rose-700",
    badgeClass: "bg-rose-50 text-rose-700",
  },
];

export default function DemoDashboard() {
  const handleHeroMove = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
  };

  return (
    <div className="space-y-8 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <section
        onMouseMove={handleHeroMove}
        className="hero-spotlight overflow-hidden rounded-2xl border border-[#E5DEC9] bg-[#FBF8F1] px-6 py-10 text-[#13221A] shadow-card sm:px-12 sm:py-14 lg:px-16"
      >
        <div className="relative max-w-4xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#E5C9C3] bg-[#F9EBE8] px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wide text-[#9E2B21]">
            <span className="h-2 w-2 rounded-full bg-[#B9382C]" />
            Medicine Supply Intelligence
          </span>
          <h1 className="mt-6 max-w-3xl font-display text-4xl font-semibold leading-tight tracking-tight text-[#13221A] sm:text-6xl lg:text-[66px] lg:leading-[1.06]">
            Keep Essential Medicines Moving.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-[#435048] sm:text-lg">
            Spot shortages early, prevent batch expiry waste, and coordinate
            real PHC-to-PHC transfers before patients ever face a stock-out.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to="/login"
              className="rounded-full bg-[#143D2B] px-6 py-3 text-sm font-semibold text-[#FBF8F1] shadow-sm transition hover:bg-[#1D553C]"
            >
              Sign in to portal
            </Link>
            <Link
              to="/map"
              className="rounded-full border border-[#143D2B]/30 bg-white px-5 py-3 text-sm font-semibold text-[#143D2B] transition hover:border-[#143D2B] hover:bg-[#F3EFE4]"
            >
              Open live map
            </Link>
            <a
              href="#demo-overview"
              className="rounded-full px-4 py-3 text-sm font-medium text-[#526058] transition hover:text-[#143D2B]"
            >
              Explore overview ↓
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

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {demoMetrics.map((metric) => (
            <div
              key={metric.label}
              className={`rounded-xl border border-slate-200 border-t-4 bg-white p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover sm:p-6 ${metric.accent}`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {metric.label}
              </p>
              <p
                className={`mt-3 font-sans text-3xl font-bold tabular-nums tracking-tight ${metric.valueClass}`}
              >
                {metric.value}
              </p>
              <span
                className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${metric.badgeClass}`}
              >
                {metric.detail}
              </span>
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

        <section className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 via-white to-sky-50 p-5 shadow-card sm:p-7">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            Official tools
          </p>
          <h2 className="mt-2 text-lg font-bold text-slate-900">
            Continue to operational workflows
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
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
            className="mt-5 inline-flex rounded-full bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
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
