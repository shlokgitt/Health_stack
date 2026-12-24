import { loadInventoryWithRisk } from "../services/riskRows.js";
import { isAdminUser, isPhcInAdminScope } from "../services/adminScope.js";

export async function listAlerts(req, res) {
  try {
    const rawRows = await loadInventoryWithRisk(
      req.user?.role === "PHC" ? { phcId: req.user.phc_id } : {}
    );
    const rows = isAdminUser(req.user)
      ? rawRows.filter((row) => isPhcInAdminScope(req.user, row))
      : rawRows;
    res.json(
      rows
        .filter((row) => row.risk_level !== "LOW")
        .map((row) => ({
          ...row,
          risk_level: row.ui_risk_level,
          stockout_risk_level: row.risk_level,
        }))
    );
  } catch (error) {
    console.error("Alert generation error:", error);
    res.status(500).json({ error: "Failed to fetch alerts" });
  }
}
