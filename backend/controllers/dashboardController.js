import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { isAdminUser, isPhcInAdminScope } from "../services/adminScope.js";

export async function getDashboardSummary(req, res) {
  try {
    const [phcCounts, rawInventoryRows] = await Promise.all([
      pool.query(`
        SELECT COUNT(*)::int AS phc_count,
               COUNT(*) FILTER (WHERE is_active)::int AS active_phc_count
        FROM phc
      `),
      loadInventoryWithRisk({
        phcId: req.user?.role === "PHC" ? req.user.phc_id : undefined,
        includeForecast: false,
      }),
    ]);

    const inventoryRows = isAdminUser(req.user)
      ? rawInventoryRows.filter((row) => isPhcInAdminScope(req.user, row))
      : rawInventoryRows;

    const alerts = inventoryRows
      .filter((row) => row.risk_level !== "LOW")
      .map((row) => ({
        ...row,
        risk_level: row.ui_risk_level,
        stockout_risk_level: row.risk_level,
      }));
    const criticalAlerts = alerts.filter(
      (alert) => alert.risk_level === "CRITICAL"
    );
    const warningAlertCount = alerts.filter(
      (alert) => alert.risk_level === "WARNING"
    ).length;
    const counts = phcCounts.rows[0];

    res.json({
      phc_count: counts.phc_count,
      active_phc_count: counts.active_phc_count,
      active_alert_count: alerts.length,
      critical_alert_count: criticalAlerts.length,
      warning_alert_count: warningAlertCount,
      critical_alerts: criticalAlerts.slice(0, 8),
    });
  } catch (error) {
    console.error("Dashboard summary error:", error);
    res.status(500).json({ error: "Failed to fetch dashboard summary" });
  }
}
