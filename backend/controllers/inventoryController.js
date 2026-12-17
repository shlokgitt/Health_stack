import { loadInventoryWithRisk } from "../services/riskRows.js";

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
    const rows = await loadInventoryWithRisk({ phcId: req.params.phcId });
    res.json(rows.map(toInventoryRow));
  } catch (error) {
    console.error("PHC inventory error:", error);
    res.status(500).json({ error: "Failed to fetch inventory" });
  }
}

export async function getInventoryOverview(req, res) {
  try {
    const rows = await loadInventoryWithRisk();
    res.json(rows.map(toInventoryRow));
  } catch (error) {
    console.error("Inventory overview error:", error);
    res.status(500).json({ error: "Failed to fetch inventory overview" });
  }
}
