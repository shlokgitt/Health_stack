import axios from "axios";

const API_BASE =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: API_BASE,
  timeout: 25000,
  withCredentials: true,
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

export const getAdminOverview = () =>
  api.get("/admin/overview").then((response) => response.data);

export const getAdminTransfers = ({ status = "", attention = "" } = {}) =>
  api
    .get("/admin/transfers", {
      params: {
        ...(status ? { status } : {}),
        ...(attention ? { attention } : {}),
      },
    })
    .then((response) => response.data);

export const getAdminTransferDetail = (transferId) =>
  api.get(`/admin/transfers/${transferId}`).then((response) => response.data);

export const addAdminTransferComment = (transferId, message) =>
  api
    .post(`/admin/transfers/${transferId}/comment`, { message })
    .then((response) => response.data);

export const getAdminOutbox = () =>
  api.get("/admin/outbox").then((response) => response.data);

export const retryAdminOutbox = (outboxId) =>
  api.post(`/admin/outbox/${outboxId}/retry`).then((response) => response.data);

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

export const rejectTransfer = (transferId, reason) =>
  api
    .post(`/transfers/${transferId}/reject`, { reason })
    .then((response) => response.data);

export const getTransferNotifications = () =>
  api.get("/transfers/notifications").then((response) => response.data);

export const getTransferInbox = () =>
  api.get("/transfers/inbox").then((response) => response.data);

export const getTransferOutbox = () =>
  api.get("/transfers/outbox").then((response) => response.data);

export const getTransferDetail = (transferId) =>
  api.get(`/transfers/${transferId}`).then((response) => response.data);

export const createTransferRequest = (request) => {
  const idempotencyKey =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return api
    .post("/transfers/requests", request, {
      headers: { "Idempotency-Key": idempotencyKey },
    })
    .then((response) => response.data);
};

export const offerPartialTransfer = (transferId, payload) =>
  api.post(`/transfers/${transferId}/offers`, payload).then((response) => response.data);

export const acceptPartialOffer = (transferId, message = "") =>
  api
    .post(`/transfers/${transferId}/accept-offer`, message ? { message } : {})
    .then((response) => response.data);

export const declinePartialOffer = (transferId, message = "") =>
  api
    .post(`/transfers/${transferId}/decline-offer`, message ? { message } : {})
    .then((response) => response.data);

export const markUnableToFulfill = (transferId, reason) =>
  api
    .post(`/transfers/${transferId}/unable-to-fulfill`, { reason })
    .then((response) => response.data);

export const cancelTransferRequest = (transferId) =>
  api.post(`/transfers/${transferId}/cancel`).then((response) => response.data);

export const addTransferComment = (transferId, message) =>
  api
    .post(`/transfers/${transferId}/comments`, { message })
    .then((response) => response.data);

export const getSurplusOffers = (medicineId = "") =>
  api
    .get("/transfers/surplus", {
      params: medicineId ? { medicine_id: medicineId } : {},
    })
    .then((response) => response.data);

export const getMySurplusBatches = () =>
  api.get("/transfers/surplus/mine").then((response) => response.data);

export const createSurplusOffer = (offer) =>
  api.post("/transfers/surplus", offer).then((response) => response.data);

export const withdrawSurplusOffer = (offerId) =>
  api.delete(`/transfers/surplus/${offerId}`).then((response) => response.data);

export const assignTransferDelivery = (transferId, assignment) =>
  api
    .post(`/transfers/${transferId}/delivery`, assignment)
    .then((response) => response.data);

export const updateDeliveryStatus = (transferId, status, message = "") =>
  api
    .patch(`/transfers/${transferId}/delivery`, { status, message })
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