import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { isAdminUser, isPhcInAdminScope } from "../services/adminScope.js";

function toInventoryRow(row) {
  const { ui_risk_level, ...inventory } = row;
  return {
    ...inventory,
    risk_level: ui_risk_level,
    stockout_risk_level: row.risk_level,
  };
}

export async function getInventoryForPhc(req, res) {
  try {
    const requestedPhcId = req.params.phcId;

    if (req.user?.role === "PHC") {
      if (!req.user.phc_id || requestedPhcId !== req.user.phc_id) {
        return res.status(403).json({
          error: "Forbidden: You can only view your own PHC inventory",
        });
      }
    } else if (isAdminUser(req.user)) {
      const phcResult = await pool.query(
        "SELECT state, district FROM phc WHERE phc_id = $1",
        [requestedPhcId]
      );
      if (phcResult.rows.length === 0) {
        return res.status(404).json({ error: "PHC not found" });
      }
      if (!isPhcInAdminScope(req.user, phcResult.rows[0])) {
        return res.status(403).json({
          error: "Forbidden: This PHC is outside your assigned jurisdiction",
        });
      }
    } else {
      return res.status(403).json({ error: "Forbidden" });
    }

    const rows = await loadInventoryWithRisk({ phcId: requestedPhcId });
    res.json(rows.map(toInventoryRow));
  } catch (error) {
    console.error("PHC inventory error:", error);
    res.status(500).json({ error: "Failed to fetch inventory" });
  }
}

export async function getInventoryOverview(req, res) {
  try {
    if (req.user?.role === "PHC") {
      if (!req.user.phc_id) {
        return res.status(403).json({ error: "A PHC account is required" });
      }
      const rows = await loadInventoryWithRisk({ phcId: req.user.phc_id });
      return res.json(rows.map(toInventoryRow));
    }

    if (isAdminUser(req.user)) {
      const rows = await loadInventoryWithRisk();
      const scoped = rows.filter((row) => isPhcInAdminScope(req.user, row));
      return res.json(scoped.map(toInventoryRow));
    }

    return res.status(403).json({ error: "Forbidden" });
  } catch (error) {
    console.error("Inventory overview error:", error);
    res.status(500).json({ error: "Failed to fetch inventory overview" });
  }
}
