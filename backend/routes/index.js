import { Router } from "express";
import axios from "axios";
import { listExpiryRisks } from "../controllers/expiryController.js";
import { getDashboardSummary } from "../controllers/dashboardController.js";

import { login, getMe, logout } from "../controllers/authController.js";
import { authenticate } from "../middleware/authMiddleware.js";
import { idempotencyMiddleware } from "../middleware/idempotency.js";
import { createRateLimiter } from "../middleware/security.js";

import { listPhcs, getPhc } from "../controllers/phcController.js";
import {
  getInventoryForPhc,
  getInventoryOverview,
} from "../controllers/inventoryController.js";
import { listAlerts } from "../controllers/alertController.js";
import {
  addAdminTransferComment,
  getAdminMetrics,
  getAdminOverview,
  getAdminTransferDetail,
  listAdminOutbox,
  listAdminTransfers,
  retryAdminOutbox,
} from "../controllers/adminController.js";
import { getPublicMap } from "../controllers/publicMapController.js";
import { listProcurement } from "../controllers/procurementController.js";
import {
  approveTransfer,
  createTransferProposal,
  listTransfers,
  rejectTransfer,
} from "../controllers/transferController.js";
import {
  acceptPartialOffer,
  addTransferComment,
  assignTransferDelivery,
  cancelTransferRequest,
  createSurplusOffer,
  createTransferRequest,
  declinePartialOffer,
  getTransferDetail,
  listMySurplusBatches,
  listSurplusOffers,
  listTransferInbox,
  listTransferNotifications,
  listTransferOutbox,
  markUnableToFulfill,
  offerPartialTransfer,
  receiveN8nDeliveryStatus,
  updateDeliveryStatus,
  withdrawSurplusOffer,
} from "../controllers/transferCollaborationController.js";
import {
  listRecommendations,
} from "../controllers/recommendationController.js";
import { getPatientVisits } from "../controllers/patientController.js";
import { pool } from "../models/db.js";

const router = Router();

const AI_SERVICE_URL =
  process.env.AI_SERVICE_URL || "http://localhost:8000";

router.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  } catch (error) {
    console.error("Health check failed:", error.message);
    res.status(503).json({ status: "unavailable" });
  }
});

/* =========================
   AUTH ROUTES
========================= */

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: { error: "Too many login attempts. Please wait 15 minutes and try again." },
});

router.post("/auth/login", loginLimiter, login);

router.get("/auth/me", authenticate, getMe);

router.post("/auth/logout", authenticate, logout);

router.get("/dashboard/summary", authenticate, getDashboardSummary);

router.get("/admin/overview", authenticate, getAdminOverview);
router.get("/admin/metrics", authenticate, getAdminMetrics);
router.get("/admin/transfers", authenticate, listAdminTransfers);
router.get("/admin/transfers/:transferId", authenticate, getAdminTransferDetail);
router.post(
  "/admin/transfers/:transferId/comment",
  authenticate,
  addAdminTransferComment
);
router.get("/admin/outbox", authenticate, listAdminOutbox);
router.post("/admin/outbox/:outboxId/retry", authenticate, retryAdminOutbox);

router.get("/public/map", getPublicMap);


/* =========================
   PHC ROUTES
========================= */

router.get("/phcs", authenticate, listPhcs);

router.get("/phcs/:id", authenticate, getPhc);


/* =========================
   PATIENTS ROUTE
========================= */

router.get("/patients/:phcId", authenticate, getPatientVisits);


/* =========================
   INVENTORY ROUTES
========================= */

router.get("/inventory", authenticate, getInventoryOverview);

router.get("/inventory/:phcId", authenticate, getInventoryForPhc);


/* =========================
   ALERT ROUTES
========================= */

router.get("/alerts", authenticate, listAlerts);


/* =========================
   AI FORECAST
========================= */

router.get("/forecasts/:phcId", authenticate, async (req, res) => {
  try {
    const response = await axios.get(
      `${AI_SERVICE_URL}/forecasts/${req.params.phcId}`,
      {
        timeout: 8000,
      }
    );

    res.json(response.data);
  } catch (error) {
    console.error("Forecast service error:", error.message);

    res.status(503).json({
      error: "AI forecast service unavailable",
      message:
        "Start the Python AI service on port 8000 to use forecasting.",
    });
  }
});


/* =========================
   AI STOCKOUT PREDICTION
========================= */

router.post("/predictions/stockout", authenticate, async (req, res) => {
  try {
    const { phc_id, medicine_id } = req.body;

    /* -------------------------
       Validate request
    ------------------------- */

    if (!phc_id || !medicine_id) {
      return res.status(400).json({
        error: "phc_id and medicine_id are required",
      });
    }


    /* -------------------------
       Get latest inventory
    ------------------------- */

    const inventoryResult = await pool.query(
      `
      SELECT
        i.phc_id,
        i.medicine_id,
        i.current_stock,
        i.minimum_stock,
        i.maximum_stock,
        i.date,
        m.lead_time_days
      FROM inventory i
      JOIN medicine m ON m.medicine_id = i.medicine_id
      WHERE i.phc_id = $1
        AND i.medicine_id = $2
      ORDER BY i.date DESC
      LIMIT 1
      `,
      [phc_id, medicine_id]
    );

    if (inventoryResult.rows.length === 0) {
      return res.status(404).json({
        error: "Inventory data not found for this PHC and medicine",
      });
    }

    const inventory = inventoryResult.rows[0];


    /* -------------------------
       Get 30-day consumption
    ------------------------- */

    const consumptionResult = await pool.query(
      `
      SELECT
        COALESCE(AVG(c.quantity_used), 0) AS avg_daily_consumption
      FROM consumption c
      WHERE c.phc_id = $1
        AND c.medicine_id = $2
        AND c.date > (SELECT MAX(date) FROM consumption) - INTERVAL '30 days'
      `,
      [phc_id, medicine_id]
    );

    const avgDailyConsumption = Number(
      consumptionResult.rows[0]?.avg_daily_consumption || 0
    );


    /* -------------------------
       Send DB data to Python AI
    ------------------------- */

    const aiPayload = {
      phc_id,
      medicine_id,

      current_stock: Number(inventory.current_stock),

      avg_daily_consumption: avgDailyConsumption,

      supplier_lead_time_days: Number(inventory.lead_time_days),
    };

    console.log("Stockout AI request:", aiPayload);

    const response = await axios.post(
      `${AI_SERVICE_URL}/predictions/stockout`,
      aiPayload,
      {
        timeout: 8000,
      }
    );


    /* -------------------------
       Return AI + DB information
    ------------------------- */

    res.json({
      ...response.data,

      current_stock: Number(inventory.current_stock),

      minimum_stock: Number(inventory.minimum_stock),

      maximum_stock: Number(inventory.maximum_stock),
      supplier_lead_time_days: Number(inventory.lead_time_days),

      inventory_date: inventory.date,

      avg_daily_consumption: avgDailyConsumption,
    });

  } catch (error) {
    console.error(
      "Stockout prediction error:",
      error.response?.data || error.message
    );

    /* -------------------------
       AI service unavailable
    ------------------------- */

    if (error.code === "ECONNREFUSED" || error.code === "ECONNABORTED") {
      return res.status(503).json({
        error: "AI stock-out service unavailable",
        message:
          "Start the Python AI service on port 8000 to use stock-out prediction.",
      });
    }


    /* -------------------------
       Python returned an error
    ------------------------- */

    if (error.response) {
      return res.status(503).json({
        error: "AI stock-out prediction failed",
        message:
          error.response.data?.detail ||
          error.response.data?.error ||
          "Python AI service returned an error.",
      });
    }


    /* -------------------------
       Database / backend error
    ------------------------- */

    return res.status(500).json({
      error: "Failed to generate stock-out prediction",
      message: error.message,
    });
  }
});


/* =========================
   RECOMMENDATIONS
========================= */

router.get(
  "/recommendations",
  authenticate,
  listRecommendations
);
/* =========================
   EXPIRY INTELLIGENCE
========================= */

router.get("/expiry-risks", authenticate, listExpiryRisks);

/* =========================
   PROCUREMENT
========================= */

router.get("/procurement", authenticate, listProcurement);

/* =========================
   TRANSFER WORKFLOW
========================= */

router.get("/transfers/notifications", authenticate, listTransferNotifications);
router.get("/transfers/inbox", authenticate, listTransferInbox);
router.get("/transfers/outbox", authenticate, listTransferOutbox);
router.get("/transfers/surplus/mine", authenticate, listMySurplusBatches);
router.get("/transfers/surplus", authenticate, listSurplusOffers);
router.post("/transfers/surplus", authenticate, createSurplusOffer);
router.delete(
  "/transfers/surplus/:offerId",
  authenticate,
  withdrawSurplusOffer
);
router.post(
  "/transfers/requests",
  authenticate,
  idempotencyMiddleware,
  createTransferRequest
);
router.get("/transfers/:transferId", authenticate, getTransferDetail);
router.post(
  "/transfers/:transferId/offers",
  authenticate,
  offerPartialTransfer
);
router.post(
  "/transfers/:transferId/accept-offer",
  authenticate,
  acceptPartialOffer
);
router.post(
  "/transfers/:transferId/decline-offer",
  authenticate,
  declinePartialOffer
);
router.post(
  "/transfers/:transferId/unable-to-fulfill",
  authenticate,
  markUnableToFulfill
);
router.post(
  "/transfers/:transferId/cancel",
  authenticate,
  cancelTransferRequest
);
router.post(
  "/transfers/:transferId/comments",
  authenticate,
  addTransferComment
);
router.post(
  "/transfers/:transferId/delivery",
  authenticate,
  assignTransferDelivery
);
router.patch(
  "/transfers/:transferId/delivery",
  authenticate,
  updateDeliveryStatus
);
router.post(
  "/integrations/n8n/delivery-status",
  receiveN8nDeliveryStatus
);
router.get("/transfers", authenticate, listTransfers);
router.post("/transfers", authenticate, createTransferProposal);
router.post("/transfers/:transferId/approve", authenticate, approveTransfer);
router.post("/transfers/:transferId/reject", authenticate, rejectTransfer);


/* =========================
   EXPORT ROUTER
========================= */

export default router;