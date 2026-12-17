import axios from "axios";

const API_BASE =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: API_BASE,
  headers: {
    "Content-Type": "application/json",
  },
});

export const getSystemStatus = () =>
  api.get("/health", { timeout: 5000 }).then((response) => response.data);

export const getPhcs = (active = false) =>
  api
    .get("/phcs", {
      params: active ? { active: "true" } : {},
    })
    .then((response) => response.data);

export const getPublicMap = () =>
  api.get("/public/map").then((response) => response.data);

export const getDashboardSummary = () =>
  api.get("/dashboard/summary").then((response) => response.data);

export const getPhc = (id) =>
  api.get(`/phcs/${id}`).then((response) => response.data);

export const getInventoryOverview = () =>
  api.get("/inventory").then((response) => response.data);

export const getInventoryForPhc = (phcId) =>
  api
    .get(`/inventory/${phcId}`)
    .then((response) => response.data);

export const getAlerts = () =>
  api.get("/alerts").then((response) => response.data);

export const getRecommendations = ({
  limit = 12,
  medicine_id = "",
} = {}) =>
  api
    .get("/recommendations", {
      params: {
        limit,
        ...(medicine_id ? { medicine_id } : {}),
      },
    })
    .then((response) => response.data);

export const getProcurement = () =>
  api.get("/procurement").then((response) => response.data);

export const getTransfers = (status = "") =>
  api
    .get("/transfers", {
      params: status ? { status } : {},
    })
    .then((response) => response.data);

export const createTransferProposal = (transfer) =>
  api
    .post("/transfers", {
      source_phc: transfer.source_phc,
      destination_phc: transfer.destination_phc,
      medicine_id: transfer.medicine_id,
      batch_no: transfer.batch_no,
      quantity: transfer.quantity,
      projected_waste_avoided: transfer.projected_waste_avoided,
      distance_km: transfer.distance_km,
      explanation: transfer.explanation,
      reason: transfer.reason,
    })
    .then((response) => response.data);

export const approveTransfer = (transferId) =>
  api
    .post(`/transfers/${transferId}/approve`)
    .then((response) => response.data);

export const rejectTransfer = (transferId) =>
  api
    .post(`/transfers/${transferId}/reject`)
    .then((response) => response.data);

    export const getExpiryRisks = ({
  phc_id = "",
  risk = "",
  at_risk_only = false,
  limit = 200,
} = {}) =>
  api
    .get("/expiry-risks", {
      params: {
        limit,
        ...(phc_id ? { phc_id } : {}),
        ...(risk ? { risk } : {}),
        ...(at_risk_only ? { at_risk_only: "true" } : {}),
      },
    })
    .then((response) => response.data);

export const predictStockout = (payload) =>
  api
    .post("/predictions/stockout", payload)
    .then((response) => response.data);

export const getForecast = (phcId) =>
  api
    .get(`/forecasts/${phcId}`)
    .then((response) => response.data);

export default api;