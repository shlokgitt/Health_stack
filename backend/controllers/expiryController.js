import { pool } from "../models/db.js";
import { projectBatchWaste } from "../services/expiry.js";
import { isAdminUser, isPhcInAdminScope } from "../services/adminScope.js";

const RISK_ORDER = { EXPIRED: 0, HIGH: 1, MEDIUM: 2, LOW: 3, OK: 4 };

// GET /api/expiry-risks?phc_id=PHC003&risk=HIGH&at_risk_only=true&limit=200
export async function listExpiryRisks(req, res) {
  try {
    const { phc_id, risk } = req.query;
    let effectivePhcId = phc_id || null;

    if (req.user?.role === "PHC") {
      if (!req.user.phc_id) {
        return res.status(403).json({ error: "A PHC account is required" });
      }
      if (effectivePhcId && effectivePhcId !== req.user.phc_id) {
        return res.status(403).json({
          error: "Forbidden: You can only view expiry risks for your own PHC",
        });
      }
      effectivePhcId = req.user.phc_id;
    } else if (!isAdminUser(req.user)) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const atRiskOnly = req.query.at_risk_only === "true";
    const limit = Math.min(
      Math.max(parseInt(req.query.limit || "200", 10), 1),
      1000
    );
    const offset = Math.max(parseInt(req.query.offset || "0", 10) || 0, 0);

    const params = [];
    let phcFilter = "";
    if (effectivePhcId) {
      params.push(effectivePhcId);
      phcFilter = `AND b.phc_id = $${params.length}`;
    }

    // "Today" is the latest date in the data, so the demo keeps working
    // even though the data was generated in the past.
    const result = await pool.query(
      `
      WITH asof AS (
        SELECT MAX(date) AS d FROM consumption
      ),
      demand AS (
        SELECT c.phc_id, c.medicine_id,
               AVG(c.quantity_used)::float AS avg_daily
        FROM consumption c, asof
        WHERE c.date > asof.d - INTERVAL '30 days'
        GROUP BY c.phc_id, c.medicine_id
      )
      SELECT b.phc_id, p.name AS phc_name, p.district, p.state,
             b.medicine_id, m.name AS medicine_name, m.unit,
             b.batch_no, b.quantity,
             b.expiry_date::text AS expiry_date,
             COALESCE(dm.avg_daily, 0) AS avg_daily,
             (SELECT d::text FROM asof) AS as_of
      FROM inventory_batch b
      JOIN phc p ON p.phc_id = b.phc_id
      JOIN medicine m ON m.medicine_id = b.medicine_id
      LEFT JOIN demand dm
        ON dm.phc_id = b.phc_id AND dm.medicine_id = b.medicine_id
      WHERE b.quantity > 0
      ${phcFilter}
      ORDER BY b.phc_id, b.medicine_id, b.expiry_date
      `,
      params
    );

    // Group rows by PHC + medicine, then run the FEFO projection per group
    const groups = new Map();
    let asOf = null;
    for (const row of result.rows) {
      asOf = row.as_of;
      const key = `${row.phc_id}|${row.medicine_id}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }

    let rows = [];
    for (const batches of groups.values()) {
      const first = batches[0];
      if (isAdminUser(req.user) && !isPhcInAdminScope(req.user, first)) {
        continue;
      }
      const projected = projectBatchWaste(batches, first.avg_daily, asOf);
      for (const b of projected) {
        rows.push({
          phc_id: b.phc_id,
          phc_name: b.phc_name,
          district: b.district,
          state: b.state,
          medicine_id: b.medicine_id,
          medicine_name: b.medicine_name,
          unit: b.unit,
          batch_no: b.batch_no,
          quantity: b.quantity,
          expiry_date: b.expiry_date,
          days_to_expiry: b.days_to_expiry,
          daily_demand: Number(Number(b.avg_daily).toFixed(1)),
          projected_consumed: b.projected_consumed,
          projected_waste: b.projected_waste,
          waste_pct: b.waste_pct,
          risk_level: b.risk_level,
          action: b.action,
        });
      }
    }

    // Summary is computed before filtering/limiting
    const atRisk = rows.filter((r) => r.risk_level !== "OK");
    const summary = {
      as_of_date: asOf,
      batches_total: rows.length,
      batches_at_risk: atRisk.length,
      high_risk_batches: rows.filter((r) => r.risk_level === "HIGH").length,
      expired_batches: rows.filter((r) => r.risk_level === "EXPIRED").length,
      units_at_risk: atRisk.reduce((sum, r) => sum + r.projected_waste, 0),
    };

    if (risk) rows = rows.filter((r) => r.risk_level === risk.toUpperCase());
    if (atRiskOnly) rows = rows.filter((r) => r.risk_level !== "OK");

    // Most urgent first: risk level, then soonest expiry, then most waste
    rows.sort(
      (a, b) =>
        RISK_ORDER[a.risk_level] - RISK_ORDER[b.risk_level] ||
        a.days_to_expiry - b.days_to_expiry ||
        b.projected_waste - a.projected_waste
    );

    const paged = rows.slice(offset, offset + limit);
    res.json({
      summary,
      total: rows.length,
      limit,
      offset,
      has_more: offset + paged.length < rows.length,
      count: paged.length,
      batches: paged,
    });
  } catch (error) {
    console.error("Expiry risk error:", error);
    res.status(500).json({
      error: "Failed to compute expiry risks",
      details: error.message,
    });
  }
}