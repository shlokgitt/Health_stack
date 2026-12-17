import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";

export async function getPublicMap(_req, res) {
  try {
    const [phcs, riskRows] = await Promise.all([
      pool.query(
        `SELECT phc_id, name, district, state, latitude, longitude
         FROM phc
         WHERE is_active = TRUE
         ORDER BY state, district, name`
      ),
      loadInventoryWithRisk({ includeForecast: false }),
    ]);

    const riskByPhc = new Map();
    for (const row of riskRows) {
      const currentRisk = riskByPhc.get(row.phc_id) || "NORMAL";
      if (row.ui_risk_level === "CRITICAL") {
        riskByPhc.set(row.phc_id, "CRITICAL");
      } else if (
        row.ui_risk_level === "WARNING" &&
        currentRisk === "NORMAL"
      ) {
        riskByPhc.set(row.phc_id, "WARNING");
      }
    }

    res.json(
      phcs.rows.map((phc) => ({
        ...phc,
        risk_level: riskByPhc.get(phc.phc_id) || "NORMAL",
      }))
    );
  } catch (error) {
    console.error("Public map data error:", error);
    res.status(500).json({ error: "Failed to fetch public map data" });
  }
}
