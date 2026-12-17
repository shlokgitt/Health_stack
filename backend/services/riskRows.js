import { pool } from "../models/db.js";
import { addForecastDemand } from "./forecastClient.js";
import { calculateStockoutRisk, toUiLevel } from "./risk.js";

export async function loadInventoryWithRisk({
  phcId,
  medicineId,
  includeForecast = true,
} = {}) {
  const result = await pool.query(
    `
    WITH asof AS (
      SELECT MAX(date) AS d FROM consumption
    ),
    latest_inventory AS (
      SELECT DISTINCT ON (i.phc_id, i.medicine_id)
        i.phc_id, i.medicine_id, i.current_stock,
        i.minimum_stock, i.maximum_stock, i.date
      FROM inventory i
      WHERE ($1::varchar IS NULL OR i.phc_id = $1)
        AND ($2::varchar IS NULL OR i.medicine_id = $2)
      ORDER BY i.phc_id, i.medicine_id, i.date DESC
    ),
    consumption_30 AS (
      SELECT c.phc_id, c.medicine_id,
             AVG(c.quantity_used)::float AS avg_30d
      FROM consumption c
      CROSS JOIN asof
      WHERE c.date > asof.d - INTERVAL '30 days'
        AND c.date <= asof.d
        AND ($1::varchar IS NULL OR c.phc_id = $1)
        AND ($2::varchar IS NULL OR c.medicine_id = $2)
      GROUP BY c.phc_id, c.medicine_id
    )
    SELECT li.phc_id, p.name AS phc_name, p.district, p.state,
           p.latitude, p.longitude,
           li.medicine_id, m.name AS medicine_name, m.unit,
           li.current_stock, li.minimum_stock, li.maximum_stock, li.date,
           m.lead_time_days,
           COALESCE(c30.avg_30d, 0)::float AS avg_30d
    FROM latest_inventory li
    JOIN phc p ON p.phc_id = li.phc_id AND p.is_active = TRUE
    JOIN medicine m ON m.medicine_id = li.medicine_id
    LEFT JOIN consumption_30 c30
      ON c30.phc_id = li.phc_id AND c30.medicine_id = li.medicine_id
    ORDER BY p.state, p.district, p.name, m.name
    `,
    [phcId || null, medicineId || null]
  );

  const forecasted = includeForecast
    ? await addForecastDemand(result.rows)
    : result.rows.map((row) => ({
        ...row,
        avg_daily_consumption: Number(row.avg_30d) || 0,
      }));
  return forecasted.map((row) => {
    const risk = calculateStockoutRisk({
      currentStock: row.current_stock,
      avgDailyConsumption: row.avg_daily_consumption,
      leadTimeDays: row.lead_time_days,
    });

    return {
      ...row,
      current_stock: Number(row.current_stock),
      minimum_stock: Number(row.minimum_stock),
      maximum_stock: Number(row.maximum_stock),
      lead_time_days: Number(row.lead_time_days),
      avg_30d: Number(row.avg_30d),
      avg_daily_consumption: Number(row.avg_daily_consumption),
      ...risk,
      ui_risk_level: toUiLevel(risk.risk_level),
    };
  });
}
