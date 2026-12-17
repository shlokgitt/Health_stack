import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getSystemStatus } from "../services/api.js";

const navigation = [
  {
    name: "Dashboard",
    path: "/",
    icon: "▦",
  },
  {
    name: "Map",
    path: "/map",
    icon: "⌖",
  },
  {
    name: "Inventory",
    path: "/inventory",
    icon: "▤",
  },
  {
    name: "Recommendations",
    path: "/recommendations",
    icon: "↗",
  },
  {
    name: "Expiry",
    path: "/expiry",
    icon: "◷",
  },
  {
    name: "Procurement",
    path: "/procurement",
    icon: "▣",
  },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const [systemStatus, setSystemStatus] = useState("checking");

  useEffect(() => {
    let active = true;

    const checkSystemStatus = async () => {
      try {
        await getSystemStatus();
        if (active) setSystemStatus("online");
      } catch {
        if (active) setSystemStatus("offline");
      }
    };

    checkSystemStatus();
    const intervalId = window.setInterval(checkSystemStatus, 30000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const statusStyles = {
    checking: "bg-slate-100 text-slate-600",
    online: "bg-emerald-50 text-emerald-700",
    offline: "bg-red-50 text-red-700",
  };
  const statusLabels = {
    checking: "Checking system",
    online: "System Live",
    offline: "System Offline",
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Health Help
            </h1>

            <p className="text-xs text-slate-500">
              Medicine Supply Intelligence
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div
              role="status"
              aria-live="polite"
              aria-label={statusLabels[systemStatus]}
              className={`flex items-center gap-2 rounded-full px-2 py-1.5 text-xs font-medium sm:px-3 ${statusStyles[systemStatus]}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  systemStatus === "online"
                    ? "bg-emerald-500"
                    : systemStatus === "offline"
                      ? "bg-red-500"
                      : "bg-slate-400"
                }`}
              />
              <span className="hidden sm:inline">
                {statusLabels[systemStatus]}
              </span>
              <span className="sm:hidden">
                {systemStatus === "online"
                  ? "Live"
                  : systemStatus === "offline"
                    ? "Offline"
                    : "Checking"}
              </span>
            </div>

            {!user && (
              <Link
                to="/login"
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
              >
                Sign in
              </Link>
            )}

            {user && (
              <div className="flex items-center gap-3 border-l pl-4 border-slate-200">
                <div className="text-right hidden sm:block">
                  <p className="text-sm font-semibold text-slate-800 uppercase">{user.phc_id}</p>
                  <p className="text-xs text-slate-500">{user.role}</p>
                </div>
                <button
                  onClick={logout}
                  className="rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200 transition"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col md:flex-row">
        <aside className="w-full border-b border-slate-200 bg-white md:min-h-[calc(100vh-73px)] md:w-60 md:border-b-0 md:border-r">
          <nav className="flex gap-1 overflow-x-auto p-3 md:flex-col md:p-4">
            {navigation.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/"}
                className={({ isActive }) =>
                  [
                    "flex min-w-fit items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                    isActive
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                  ].join(" ")
                }
              >
                <span className="w-5 text-center text-base">
                  {item.icon}
                </span>

                {item.name}
              </NavLink>
            ))}
          </nav>

        </aside>

        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}