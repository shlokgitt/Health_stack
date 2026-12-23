import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";

import Layout from "./components/Layout.jsx";
import HomeDashboard from "./components/HomeDashboard.jsx";
import MapView from "./pages/MapView.jsx";
import InventoryView from "./pages/InventoryView.jsx";
import RecommendationsView from "./pages/RecommendationsView.jsx";
import Login from "./pages/Login.jsx";
import DemoCredentials from "./pages/DemoCredentials.jsx";
import ExpiryView from "./pages/ExpiryView.jsx";
import ProcurementView from "./pages/ProcurementView.jsx";
import TransferCenter from "./pages/TransferCenter.jsx";
import {
  ContactUs,
  PrivacyPolicy,
  TermsOfUse,
} from "./pages/LegalPages.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/demo-credentials" element={<DemoCredentials />} />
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
      </AuthProvider>
    </BrowserRouter>
  );
}