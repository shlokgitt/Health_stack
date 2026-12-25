import axios from "axios";
import { createCircuitBreaker } from "./circuitBreaker.js";

const AI_SERVICE_URL =
  process.env.AI_SERVICE_URL || "http://localhost:8000";
const FORECAST_CACHE_MS = 5 * 60 * 1000;
const FAILURE_CACHE_MS = 30 * 1000;
const aiBreaker = createCircuitBreaker({ failureThreshold: 2, cooldownMs: 30_000 });

let cachedForecasts = null;
let cacheExpiresAt = 0;
let forecastRequest = null;

async function loadForecasts() {
  if (cachedForecasts && Date.now() < cacheExpiresAt) {
    return cachedForecasts;
  }
  if (forecastRequest) return forecastRequest;

  forecastRequest = aiBreaker
    .execute(() => axios.get(`${AI_SERVICE_URL}/forecasts`, { timeout: 6000 }))
    .then((response) => {
      const rows = response.data?.forecasts;
      if (!Array.isArray(rows)) {
        throw new Error("AI forecast response did not contain a forecasts array");
      }

      const forecasts = new Map();
      for (const row of rows) {
        const demand = Number(row.forecast_daily_demand);
        if (
          row.phc_id &&
          row.medicine_id &&
          Number.isFinite(demand) &&
          demand >= 0
        ) {
          forecasts.set(`${row.phc_id}-${row.medicine_id}`, row);
        }
      }

      cachedForecasts = forecasts;
      cacheExpiresAt = Date.now() + FORECAST_CACHE_MS;
      return forecasts;
    })
    .catch((error) => {
      console.warn(
        "AI forecasts unavailable; using 30-day average demand:",
        error.message
      );
      cachedForecasts = new Map();
      cacheExpiresAt = Date.now() + FAILURE_CACHE_MS;
      return cachedForecasts;
    })
    .finally(() => {
      forecastRequest = null;
    });

  return forecastRequest;
}

export async function addForecastDemand(rows) {
  const forecasts = await loadForecasts();

  return rows.map((row) => {
    const forecast = forecasts.get(`${row.phc_id}-${row.medicine_id}`);
    if (forecast) {
      return {
        ...row,
        avg_daily_consumption: Number(forecast.forecast_daily_demand),
        forecast_7_days: Number(forecast.forecast_7_days),
        demand_source: "xgboost",
      };
    }

    return {
      ...row,
      avg_daily_consumption: Number(row.avg_30d) || 0,
      demand_source: "avg_30d",
    };
  });
}
