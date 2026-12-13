import { Router } from "express";
import axios from "axios";
import { listExpiryRisks } from "../controllers/expiryController.js";

import { login, getMe, logout } from "../controllers/authController.js";
import { authenticate } from "../middleware/authMiddleware.js";

import { listPhcs, getPhc } from "../controllers/phcController.js";
import {
  getInventoryForPhc,
  getInventoryOverview,
} from "../controllers/inventoryController.js";
import { listAlerts } from "../controllers/alertController.js";
import {
  listRecommendations,
} from "../controllers/recommendationController.js";
import { getPatientVisits } from "../controllers/patientController.js";
import { pool } from "../models/db.js";

const router = Router();

const AI_SERVICE_URL =
  process.env.AI_SERVICE_URL || "http://localhost:8000";

/* =========================
   AUTH ROUTES
========================= */

router.post("/auth/login", login);

router.get("/auth/me", authenticate, getMe);

router.post("/auth/logout", authenticate, logout);


/* =========================
   PHC ROUTES
========================= */

router.get("/phcs", authenticate, listPhcs);

router.get("/phcs/:id", authenticate, getPhc);


/* =========================
   PATIENTS ROUTE
========================= */

router.get("/patients/:phcId", getPatientVisits);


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

router.get("/forecasts/:phcId", async (req, res) => {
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
        i.date
      FROM inventory i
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

      supplier_lead_time_days: 5,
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
   TRANSFER APPROVAL
========================= */

router.post("/transfers", authenticate, async (req, res) => {
  try {
    const {
      source_phc,
      destination_phc,
      medicine_id,
      quantity,
      distance_km,
      explanation,
    } = req.body;


    /* -------------------------
       Validate required fields
    ------------------------- */

    if (
      !source_phc ||
      !destination_phc ||
      !medicine_id ||
      !quantity
    ) {
      return res.status(400).json({
        error:
          "source_phc, destination_phc, medicine_id and quantity are required",
      });
    }


    /* -------------------------
       Prevent same PHC transfer
    ------------------------- */

    if (source_phc === destination_phc) {
      return res.status(400).json({
        error: "Source and destination PHCs must be different",
      });
    }


    /* -------------------------
       Validate quantity
    ------------------------- */

    if (Number(quantity) <= 0) {
      return res.status(400).json({
        error: "Transfer quantity must be greater than zero",
      });
    }


    /* -------------------------
       Insert approved transfer
    ------------------------- */

    const result = await pool.query(
      `
      INSERT INTO transfer (
        source_phc,
        destination_phc,
        medicine_id,
        quantity,
        distance_km,
        status,
        explanation
      )
      VALUES ($1, $2, $3, $4, $5, 'approved', $6)
      RETURNING *
      `,
      [
        source_phc,
        destination_phc,
        medicine_id,
        Number(quantity),
        distance_km || null,
        explanation || null,
      ]
    );


    /* -------------------------
       Return created transfer
    ------------------------- */

    res.status(201).json({
      message: "Transfer approved successfully",
      transfer: result.rows[0],
    });

  } catch (error) {
    console.error("Transfer error:", error);

    res.status(500).json({
      error: "Failed to create transfer",
      details: error.message,
    });
  }
});


/* =========================
   EXPORT ROUTER
========================= */

export default router;