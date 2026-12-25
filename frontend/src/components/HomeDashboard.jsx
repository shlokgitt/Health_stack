import { useAuth } from "../context/AuthContext";
import AdminDashboard from "../pages/AdminDashboard.jsx";
import Dashboard from "../pages/Dashboard.jsx";
import DemoDashboard from "../pages/DemoDashboard.jsx";
import { DashboardSkeleton } from "./Skeleton.jsx";

export default function HomeDashboard() {
  const { user, loading } = useAuth();

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (!user) return <DemoDashboard />;
  if (["DISTRICT_ADMIN", "STATE_ADMIN"].includes(user.role)) {
    return <AdminDashboard />;
  }
  return <Dashboard />;
}
