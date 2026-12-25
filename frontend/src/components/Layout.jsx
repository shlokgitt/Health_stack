import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  getAdminOverview,
  getSystemStatus,
  getTransferNotifications,
} from "../services/api.js";
import SiteFooter from "./SiteFooter.jsx";

const navigation = [
  {
    name: "Dashboard",
    path: "/",
    icon: "dashboard",
    tint: "text-teal-700 bg-teal-50",
  },
  {
    name: "Map",
    path: "/map",
    icon: "map",
    tint: "text-sky-700 bg-sky-50",
  },
  {
    name: "Inventory",
    path: "/inventory",
    icon: "inventory",
    tint: "text-emerald-700 bg-emerald-50",
  },
  {
    name: "Recommendations",
    path: "/recommendations",
    icon: "recommendations",
    tint: "text-indigo-700 bg-indigo-50",
  },
  {
    name: "Expiry risk",
    path: "/expiry",
    icon: "expiry",
    tint: "text-amber-700 bg-amber-50",
  },
  {
    name: "Procurement",
    path: "/procurement",
    icon: "procurement",
    tint: "text-cyan-700 bg-cyan-50",
  },
  {
    name: "Transfers",
    path: "/transfers",
    icon: "transfers",
    tint: "text-rose-700 bg-rose-50",
  },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [systemStatus, setSystemStatus] = useState("checking");
  const [transferActionCount, setTransferActionCount] = useState(0);
  const pillRef = useRef(null);
  const navItemsRef = useRef([]);
  const hasPositionedPill = useRef(false);
  const activeIndex = navigation.findIndex((item) => item.path === pathname);

  const movePillTo = (index, animate) => {
    const item = navItemsRef.current[index];
    const pill = pillRef.current;
    if (!item || !pill) return;

    if (!animate) {
      const previousTransition = pill.style.transition;
      pill.style.transition = "none";
      pill.style.transform = `translateX(${item.offsetLeft}px)`;
      pill.style.width = `${item.offsetWidth}px`;
      void pill.offsetWidth;
      pill.style.transition = previousTransition;
      return;
    }

    pill.style.transform = `translateX(${item.offsetLeft}px)`;
    pill.style.width = `${item.offsetWidth}px`;
  };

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

  useEffect(() => {
    if (!user) {
      setTransferActionCount(0);
      return;
    }

    let active = true;
    const loadNotifications = async () => {
      try {
        if (user.role === "PHC") {
          const data = await getTransferNotifications();
          if (active) setTransferActionCount(Number(data.action_count) || 0);
        } else if (["DISTRICT_ADMIN", "STATE_ADMIN"].includes(user.role)) {
          const data = await getAdminOverview();
          if (active) setTransferActionCount(Number(data.kpis?.attention_count) || 0);
        } else if (active) {
          setTransferActionCount(0);
        }
      } catch {
        if (active) setTransferActionCount(0);
      }
    };

    loadNotifications();
    const intervalId = window.setInterval(loadNotifications, 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [user, pathname]);

  useLayoutEffect(() => {
    movePillTo(activeIndex, hasPositionedPill.current);
    hasPositionedPill.current = true;
  }, [activeIndex, transferActionCount]);

  useEffect(() => {
    const repositionPill = () => movePillTo(activeIndex, false);
    window.addEventListener("resize", repositionPill);
    return () => window.removeEventListener("resize", repositionPill);
  }, [activeIndex]);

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
    <div className="flex min-h-screen flex-col text-slate-900">
      <div
        aria-hidden="true"
        className="h-1 w-full bg-gradient-to-r from-teal-700 via-sky-600 to-amber-500"
      />
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img src="/favicon.svg" alt="" className="h-10 w-10 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-base font-semibold tracking-tight text-slate-900">
                Health Help
              </span>
              <span className="hidden text-xs text-slate-500 sm:block">
                Medicine Supply Intelligence
              </span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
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
                className="rounded-full bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-800 sm:text-sm"
              >
                Sign in
              </Link>
            )}

            {user && (
              <div className="flex items-center gap-3 border-l border-slate-200 pl-3 sm:pl-4">
                <div className="hidden text-right sm:block">
                  <p className="text-sm font-semibold uppercase text-slate-800">
                    {user.phc_id || user.username}
                  </p>
                  <p className="text-xs text-slate-500">
                    {user.assigned_district
                      ? `${user.assigned_district} Admin`
                      : user.assigned_state
                        ? `${user.assigned_state} Admin`
                        : user.role}
                  </p>
                </div>
                <button
                  onClick={logout}
                  className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100 sm:text-sm"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto px-4 pb-3 sm:px-6 lg:px-8">
          <nav
            aria-label="Main navigation"
            className="t-tabs mx-auto w-max"
          >
            <span
            ref={pillRef}
            className="t-tabs-pill"
            aria-hidden="true"
            />
          {navigation.map((item, index) => (
            <NavLink
              key={item.path}
            ref={(element) => {
              navItemsRef.current[index] = element;
            }}
              to={item.path}
              end={item.path === "/"}
            className="t-tab group flex min-w-fit items-center gap-2.5 py-1.5 pl-1.5 pr-4 text-sm font-medium"
            >
            <span className={`t-tab-icon flex h-8 w-8 items-center justify-center rounded-full transition ${item.tint}`}>
              <NavigationIcon name={item.icon} />
              </span>

              {item.name}
              {item.path === "/transfers" && transferActionCount > 0 && (
                <span
                  aria-label={`${transferActionCount} transfer actions needed`}
                  className="ml-1 inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white"
                >
                  {transferActionCount > 99 ? "99+" : transferActionCount}
                </span>
              )}
            </NavLink>
          ))}
          </nav>
        </div>
      </header>

      <main
        key={pathname}
        className="page-enter mx-auto min-w-0 w-full max-w-7xl flex-1"
      >
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}

function NavigationIcon({ name }) {
  const iconPaths = {
    dashboard: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </>
    ),
    map: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    inventory: (
      <>
        <path d="m4 7 8-4 8 4v10l-8 4-8-4V7Z" />
        <path d="m4.5 7.3 7.5 3.8 7.5-3.8M12 11.1V21" />
      </>
    ),
    recommendations: (
      <>
        <path d="m4 17 6-6 4 4 6.5-7.5" />
        <path d="M15 7.5h5.5V13" />
      </>
    ),
    expiry: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7v5l3.5 2" />
      </>
    ),
    procurement: (
      <>
        <rect x="5" y="4.5" width="14" height="17" rx="2" />
        <path d="M9 4.5V3h6v1.5M9 10h6M9 14h6M9 18h3" />
      </>
    ),
    transfers: (
      <>
        <path d="M4 7h12l-3-3M20 17H8l3 3" />
        <path d="M16 7l3 3-3 3M8 17l-3-3 3-3" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconPaths[name]}
    </svg>
  );
}