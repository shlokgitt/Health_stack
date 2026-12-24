import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { isAdminUser, isPhcInAdminScope } from "../services/adminScope.js";
import {
  calculateOrderQuantity,
  REVIEW_PERIOD_DAYS,
} from "../services/procurement.js";

function addDays(date, days) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export async function listProcurement(req, res) {
  try {
    const [rawInventory, asOfResult, transfersResult] = await Promise.all([
      loadInventoryWithRisk(
        req.user?.role === "PHC" ? { phcId: req.user.phc_id } : {}
      ),
      pool.query("SELECT MAX(date)::text AS as_of_date FROM consumption"),
      pool.query(`
        SELECT destination_phc, medicine_id,
               COALESCE(SUM(quantity) FILTER (
                 WHERE status = 'approved'
                   AND inventory_applied_at IS NULL
               ), 0)::int AS incoming_approved_qty,
               COALESCE(SUM(
                 CASE
                   WHEN status IN ('partial_offered', 'requester_accepted')
                     THEN COALESCE(offered_quantity, quantity)
                   ELSE quantity
                 END
               ) FILTER (
                 WHERE status IN ('proposed', 'partial_offered', 'requester_accepted')
               ), 0)::int AS redistribution_covered_qty
        FROM transfer
        WHERE status IN ('approved', 'proposed', 'partial_offered', 'requester_accepted')
        GROUP BY destination_phc, medicine_id
      `),
    ]);

    const inventory = isAdminUser(req.user)
      ? rawInventory.filter((row) => isPhcInAdminScope(req.user, row))
      : rawInventory;

    const asOfDate = asOfResult.rows[0]?.as_of_date;
    if (!asOfDate) {
      return res.status(503).json({
        error: "Cannot plan procurement without a consumption as-of date",
      });
    }

    const transfersByPhcMedicine = new Map(
      transfersResult.rows.map((row) => [
        `${row.destination_phc}-${row.medicine_id}`,
        row,
      ])
    );

    const procurement = inventory
      .map((row) => {
        const inbound =
          transfersByPhcMedicine.get(`${row.phc_id}-${row.medicine_id}`) ||
          {};
        const incomingApproved = Number(inbound.incoming_approved_qty) || 0;
        const redistributionCovered =
          Number(inbound.redistribution_covered_qty) || 0;
        const safetyStock = Number(row.minimum_stock);
        const orderQuantity = calculateOrderQuantity({
          dailyDemand: row.avg_daily_consumption,
          leadTimeDays: row.lead_time_days,
          reviewPeriodDays: REVIEW_PERIOD_DAYS,
          safetyStock,
          currentStock: row.current_stock,
          incomingApproved,
          redistributionCovered,
        });

        if (orderQuantity <= 0) return null;

        return {
          phc_id: row.phc_id,
          phc_name: row.phc_name,
          district: row.district,
          state: row.state,
          medicine_id: row.medicine_id,
          medicine_name: row.medicine_name,
          unit: row.unit,
          current_stock: Number(row.current_stock),
          avg_daily_consumption: Number(row.avg_daily_consumption),
          demand_source: row.demand_source,
          lead_time_days: Number(row.lead_time_days),
          review_period_days: REVIEW_PERIOD_DAYS,
          safety_stock: safetyStock,
          incoming_approved_qty: incomingApproved,
          redistribution_covered_qty: redistributionCovered,
          order_quantity: orderQuantity,
          risk_level: row.risk_level,
          shortage_risk_pct: row.shortage_risk_pct,
          days_remaining: row.days_remaining,
          expected_arrival_date: addDays(
            asOfDate,
            Number(row.lead_time_days)
          ),
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        const daysA = a.days_remaining ?? Number.POSITIVE_INFINITY;
        const daysB = b.days_remaining ?? Number.POSITIVE_INFINITY;
        return daysA - daysB || b.order_quantity - a.order_quantity;
      });

    res.json({
      as_of_date: asOfDate,
      review_period_days: REVIEW_PERIOD_DAYS,
      count: procurement.length,
      total_order_units: procurement.reduce(
        (total, row) => total + row.order_quantity,
        0
      ),
      procurement,
    });
  } catch (error) {
    console.error("Procurement planning error:", error);
    res.status(500).json({ error: "Failed to generate procurement plan" });
  }
}
