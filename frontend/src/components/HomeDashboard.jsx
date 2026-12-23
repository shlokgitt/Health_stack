import { useAuth } from "../context/AuthContext";
import AdminDashboard from "../pages/AdminDashboard.jsx";
import Dashboard from "../pages/Dashboard.jsx";
import DemoDashboard from "../pages/DemoDashboard.jsx";

export default function HomeDashboard() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="p-6 sm:p-8">
        <p className="text-sm text-slate-500">Loading...</p>
      </div>
    );
  }

  if (!user) return <DemoDashboard />;
  if (["DISTRICT_ADMIN", "STATE_ADMIN"].includes(user.role)) {
    return <AdminDashboard />;
  }
  return <Dashboard />;
}
