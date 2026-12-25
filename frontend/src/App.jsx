import { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/Layout.jsx";
import { DashboardSkeleton } from "./components/Skeleton.jsx";

const HomeDashboard = lazy(() => import("./components/HomeDashboard.jsx"));
const MapView = lazy(() => import("./pages/MapView.jsx"));
const InventoryView = lazy(() => import("./pages/InventoryView.jsx"));
const RecommendationsView = lazy(() =>
  import("./pages/RecommendationsView.jsx")
);
const Login = lazy(() => import("./pages/Login.jsx"));
const ExpiryView = lazy(() => import("./pages/ExpiryView.jsx"));
const ProcurementView = lazy(() => import("./pages/ProcurementView.jsx"));
const TransferCenter = lazy(() => import("./pages/TransferCenter.jsx"));
const PrivacyPolicy = lazy(() =>
  import("./pages/LegalPages.jsx").then((m) => ({ default: m.PrivacyPolicy }))
);
const TermsOfUse = lazy(() =>
  import("./pages/LegalPages.jsx").then((m) => ({ default: m.TermsOfUse }))
);
const ContactUs = lazy(() =>
  import("./pages/LegalPages.jsx").then((m) => ({ default: m.ContactUs }))
);

function RouteFallback() {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <DashboardSkeleton />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Layout />}>
              <Route path="/" element={<HomeDashboard />} />
              <Route path="/map" element={<MapView />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/terms" element={<TermsOfUse />} />
              <Route path="/contact" element={<ContactUs />} />
              <Route element={<ProtectedRoute />}>
                <Route path="/inventory" element={<InventoryView />} />
                <Route path="/expiry" element={<ExpiryView />} />
                <Route path="/procurement" element={<ProcurementView />} />
                <Route path="/transfers" element={<TransferCenter />} />
                <Route
                  path="/recommendations"
                  element={<RecommendationsView />}
                />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
