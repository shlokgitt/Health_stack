import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import SiteFooter from "../components/SiteFooter.jsx";

const REPO_CREDENTIALS_URL =
  "https://github.com/shlokgitt/Health_stack/blob/main/DEMO_CREDENTIALS.md";

function AdminIcon({ className = "h-12 w-12" }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="32" cy="32" r="30" fill="#EEF2FF" />
      <path
        d="M32 13L18 19.5V31C18 40.4 24 48.2 32 51C40 48.2 46 40.4 46 31V19.5L32 13Z"
        fill="#4F46E5"
      />
      <path
        d="M32 17.5L22 22V31C22 38.2 26.4 44.3 32 46.7C37.6 44.3 42 38.2 42 31V22L32 17.5Z"
        fill="#6366F1"
      />
      <circle cx="32" cy="27.5" r="4.5" fill="#FFFFFF" />
      <path
        d="M24.5 39.5C25.6 35.6 28.5 33.5 32 33.5C35.5 33.5 38.4 35.6 39.5 39.5"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PhcAdminIcon({ className = "h-12 w-12" }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="32" cy="32" r="30" fill="#FDF2F8" />
      <rect x="16" y="21" width="32" height="27" rx="5" fill="#DB2777" />
      <rect x="22" y="15" width="20" height="8" rx="3" fill="#BE185D" />
      <path
        d="M32 27V41M25 34H39"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function InstagramMockPreview() {
  return (
    <div className="relative hidden w-full max-w-[380px] lg:block" aria-hidden="true">
      <div className="relative mx-auto h-[500px] w-[300px] -rotate-3 rounded-[40px] border-[8px] border-slate-900 bg-slate-900 p-2 shadow-2xl">
        <div className="flex h-full flex-col overflow-hidden rounded-[30px] bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <img src="/favicon.svg" alt="" className="h-6 w-6" />
              <span className="text-xs font-bold tracking-tight text-slate-900">
                Health Help
              </span>
            </div>
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
          </div>
          <div className="space-y-3 p-4">
            <div className="rounded-2xl bg-gradient-to-br from-indigo-50 via-purple-50 to-pink-50 p-4">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700">
                Live Transfer Inbox
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                Keep Essential Medicines Moving
              </p>
              <p className="mt-1 text-[11px] leading-4 text-slate-600">
                Instant PHC-to-PHC requests, partial offers, and expiry-aware approvals.
              </p>
            </div>
            {[
              { tag: "P1", title: "Amepur requested Amoxicillin", meta: "40 capsules · 2m ago", color: "bg-pink-500" },
              { tag: "P3", title: "Asadia offered 25 units", meta: "Partial offer · 8m ago", color: "bg-indigo-500" },
              { tag: "P4", title: "Thulma approved transfer", meta: "Dispatched · 15m ago", color: "bg-emerald-500" },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${item.color}`}
                >
                  {item.tag}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-slate-900">
                    {item.title}
                  </p>
                  <p className="text-[10px] text-slate-500">{item.meta}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const roleParam = searchParams.get("role");
  const activeRole =
    roleParam === "admin" || roleParam === "phc" ? roleParam : null;
  const nextPath = searchParams.get("next");

  const [username, setUsername] = useState(
    location.state?.prefill?.username || ""
  );
  const [password, setPassword] = useState(
    location.state?.prefill?.password || ""
  );
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const returnTo = location.state?.from;

  const targetNext =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : null;
  const nextQuery = returnTo
    ? `&next=${encodeURIComponent(
        `${returnTo.pathname}${returnTo.search || ""}${returnTo.hash || ""}`
      )}`
    : targetNext
      ? `&next=${encodeURIComponent(targetNext)}`
      : "";

  useEffect(() => {
    if (location.state?.prefill) {
      setUsername(location.state.prefill.username || "");
      setPassword(location.state.prefill.password || "");
    }
  }, [location.state?.prefill]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      await login(username, password);
      if (returnTo) {
        navigate(
          {
            pathname: returnTo.pathname,
            search: returnTo.search,
            hash: returnTo.hash,
          },
          { replace: true }
        );
      } else if (targetNext) {
        navigate(targetNext, { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    } catch (err) {
      setError(
        err.response?.data?.error || "Failed to login. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const roleConfig =
    activeRole === "admin"
      ? {
          badge: "Administrator Portal",
          badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
          placeholder: "Admin username",
          icon: <AdminIcon className="h-14 w-14" />,
        }
      : activeRole === "phc"
        ? {
            badge: "PHC Admin Portal",
            badgeClass: "bg-pink-50 text-pink-700 border-pink-200",
            placeholder: "PHC username (e.g. phc001)",
            icon: <PhcAdminIcon className="h-14 w-14" />,
          }
        : null;

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#FAFAFA] text-slate-900">
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center gap-12 px-4 py-10 sm:px-6">
        <InstagramMockPreview />

        <div className="w-full max-w-[380px] space-y-3">
          <section className="rounded-sm border border-[#DBDBDB] bg-white px-8 py-9">
            <div className="text-center">
              <Link
                to="/"
                className="mx-auto inline-flex flex-col items-center gap-2"
              >
                <img src="/favicon.svg" alt="" className="h-11 w-11" />
                <span className="bg-gradient-to-r from-[#833AB4] via-[#FD1D1D] to-[#F77737] bg-clip-text text-3xl font-bold tracking-tight text-transparent">
                  Health Help
                </span>
              </Link>
              <p className="mt-1 text-xs font-medium text-slate-500">
                Medicine Supply Intelligence
              </p>

              {roleConfig && (
                <div className="mt-5 flex flex-col items-center gap-2">
                  {roleConfig.icon}
                  <span
                    className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${roleConfig.badgeClass}`}
                  >
                    {roleConfig.badge}
                  </span>
                </div>
              )}
            </div>

            {location.state?.reason === "official" && (
              <div
                role="alert"
                className="mt-4 rounded border border-amber-200 bg-amber-50 p-2.5 text-center text-xs text-amber-800"
              >
                Sign in with an authorized account to access operational tools.
              </div>
            )}

            {!activeRole && (
              <div className="mt-6">
                <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Choose portal (opens in new tab)
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <a
                    href={`/login?role=admin${nextQuery}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-4 text-center transition hover:border-indigo-400 hover:bg-indigo-50/60"
                  >
                    <AdminIcon className="h-14 w-14 transition group-hover:scale-105" />
                    <span className="mt-2.5 text-xs font-semibold text-slate-900">
                      Administrator
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-500">
                      District / State ↗
                    </span>
                  </a>

                  <a
                    href={`/login?role=phc${nextQuery}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-4 text-center transition hover:border-pink-400 hover:bg-pink-50/60"
                  >
                    <PhcAdminIcon className="h-14 w-14 transition group-hover:scale-105" />
                    <span className="mt-2.5 text-xs font-semibold text-slate-900">
                      PHC Admin
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-500">
                      Health Centre ↗
                    </span>
                  </a>
                </div>

                <div className="my-5 flex items-center gap-3">
                  <span className="h-px flex-1 bg-[#DBDBDB]" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    OR
                  </span>
                  <span className="h-px flex-1 bg-[#DBDBDB]" />
                </div>
              </div>
            )}

            <form
              className={activeRole ? "mt-6 space-y-2.5" : "space-y-2.5"}
              onSubmit={handleSubmit}
            >
              <div>
                <label htmlFor="username" className="sr-only">
                  Username
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  required
                  autoComplete="username"
                  className="block w-full rounded-[4px] border border-[#DBDBDB] bg-[#FAFAFA] px-3 py-2.5 text-xs text-slate-900 placeholder-slate-500 outline-none transition focus:border-slate-400 focus:bg-white sm:text-sm"
                  placeholder={roleConfig?.placeholder || "Username (e.g. phc001)"}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="password" className="sr-only">
                  Password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="block w-full rounded-[4px] border border-[#DBDBDB] bg-[#FAFAFA] px-3 py-2.5 text-xs text-slate-900 placeholder-slate-500 outline-none transition focus:border-slate-400 focus:bg-white sm:text-sm"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded border border-red-200 bg-red-50 px-3 py-2 text-center text-xs text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="mt-2 flex w-full justify-center rounded-lg bg-[#0095F6] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1877F2] disabled:cursor-wait disabled:opacity-70"
              >
                {isLoading ? "Signing in..." : "Log in"}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-[#DBDBDB]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                DEMO
              </span>
              <span className="h-px flex-1 bg-[#DBDBDB]" />
            </div>

            <div className="flex flex-col items-center gap-2 text-center">
              <a
                href={REPO_CREDENTIALS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-[#385185] transition hover:text-[#1d2e52]"
              >
                Credentials file in repo ↗
              </a>
              <Link
                to="/demo-credentials"
                state={returnTo ? { from: returnTo } : undefined}
                className="text-xs font-medium text-[#00376B] transition hover:underline"
              >
                View all 24 demo PHC credentials
              </Link>
              {activeRole && (
                <Link
                  to="/login"
                  className="mt-1 text-xs text-slate-500 transition hover:text-slate-800"
                >
                  ← Switch portal
                </Link>
              )}
            </div>
          </section>

          <section className="rounded-sm border border-[#DBDBDB] bg-white px-6 py-4 text-center text-sm text-slate-700">
            Just exploring?{" "}
            <Link
              to="/"
              className="font-semibold text-[#0095F6] hover:text-[#1877F2]"
            >
              Return to public demo
            </Link>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
