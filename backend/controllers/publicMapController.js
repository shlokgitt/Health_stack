import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { sharedCache } from "../services/cache.js";

const MAP_CACHE_KEY = "public_map_v1";
const MAP_CACHE_TTL_MS = 30_000;

export async function getPublicMap(_req, res) {
  try {
    const cached = sharedCache.get(MAP_CACHE_KEY);
    if (cached) {
      res.setHeader("X-Cache", "HIT");
      return res.json(cached);
    }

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

    const payload = phcs.rows.map((phc) => ({
      ...phc,
      risk_level: riskByPhc.get(phc.phc_id) || "NORMAL",
    }));
    sharedCache.set(MAP_CACHE_KEY, payload, MAP_CACHE_TTL_MS);
    res.setHeader("X-Cache", "MISS");
    res.json(payload);
  } catch (error) {
    console.error("Public map data error:", error);
    res.status(500).json({ error: "Failed to fetch public map data" });
  }
}
