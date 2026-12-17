import { loadInventoryWithRisk } from "../services/riskRows.js";

export async function listAlerts(req, res) {
  try {
    const rows = await loadInventoryWithRisk();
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
