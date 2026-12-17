import { pool } from "../models/db.js";
import axios from "axios";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { projectBatchWaste } from "../services/expiry.js";
import {
  planExpiryAwareBatch,
  scoreTransferMatch,
  transferReason,
} from "../services/expiryRedistribution.js";
import { REVIEW_PERIOD_DAYS } from "../services/procurement.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

function haversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (value) => (value * Math.PI) / 180;

  const R = 6371;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) ** 2;

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function fallbackExplanation(rec) {
  const coverage =
    rec.days_remaining == null || rec.lead_time_days == null
      ? ""
      : ` Current stock covers about ${rec.days_remaining} days against a ${rec.lead_time_days}-day supplier lead time.`;
  const expiry =
    rec.batch_no && rec.expiry_date
      ? ` The selected batch ${rec.batch_no} expires on ${rec.expiry_date}; ${rec.projected_waste_avoided} projected-waste units are avoided.`
      : "";

  return (
    `${rec.destination_phc_name} has a ${rec.shortage_risk_pct}% shortage risk ` +
    `for ${rec.medicine_name}. ${rec.source_phc_name} has surplus stock and ` +
    `is approximately ${rec.distance_km} km away. A transfer of ` +
    `${rec.quantity} units is recommended to reduce the shortage risk.` +
    coverage +
    expiry +
    (rec.procurement_context ? ` ${rec.procurement_context}` : "")
  );
}

async function generateAIExplanation(rec) {
  const fallback = fallbackExplanation(rec);
  const fallbackHindi = `${rec.destination_phc_name} में ${rec.medicine_name} के लिए ${rec.shortage_risk_pct}% कमी का जोखिम है। ${rec.source_phc_name} के पास अतिरिक्त स्टॉक है और यह लगभग ${rec.distance_km} किमी दूर है। कमी के जोखिम को कम करने के लिए ${rec.quantity} इकाइयों के हस्तांतरण की सिफारिश की जाती है। (AI दर सीमा - फ़ॉलबैक उपयोग किया गया)`;

  try {
    const response = await axios.post(
      `${AI_SERVICE_URL}/recommendations/explain`,
      {
        source_phc: rec.source_phc_name,
        destination_phc: rec.destination_phc_name,
        medicine: rec.medicine_name,
        quantity: rec.quantity,
        distance_km: rec.distance_km,
        shortage_risk_pct: rec.shortage_risk_pct,
        days_remaining: rec.days_remaining,
        supplier_lead_time_days: rec.lead_time_days,
        batch_no: rec.batch_no,
        expiry_date: rec.expiry_date,
        projected_waste_avoided: rec.projected_waste_avoided,
        procurement_context: rec.procurement_context,
        translate_to: "Hindi",
      },
      {
        timeout: 10000,
      }
    );

    return {
      en: response.data?.explanation_en || fallback,
      hi: response.data?.explanation_hindi || fallbackHindi,
    };
  } catch (error) {
    console.warn(
      "AI explanation unavailable, using fallback:",
      error.message
    );

    return {
      en: fallback,
      hi: fallbackHindi,
    };
  }
}

export async function listRecommendations(req, res) {
  try {
    const limit = Math.min(
      Math.max(parseInt(req.query.limit || "12", 10), 1),
      30
    );

    const medicineId = req.query.medicine_id || null;
    const queryParams = medicineId ? [medicineId] : [];
    const inventory = await loadInventoryWithRisk({ medicineId });
    const batchResult = await pool.query(
      `
      WITH asof AS (SELECT MAX(date) AS d FROM consumption)
      SELECT b.phc_id, b.medicine_id, b.batch_no, b.quantity,
             b.expiry_date::text AS expiry_date,
             asof.d::text AS as_of
      FROM inventory_batch b
      JOIN phc p ON p.phc_id = b.phc_id AND p.is_active = TRUE
      CROSS JOIN asof
      WHERE b.quantity > 0
      ${req.query.medicine_id ? "AND b.medicine_id = $1" : ""}
      ORDER BY b.phc_id, b.medicine_id, b.expiry_date
      `,
      queryParams
    );

    const batchesByPhcMedicine = new Map();
    const asOfDate = batchResult.rows[0]?.as_of;
    const inventoryByPhcMedicine = new Map(
      inventory.map((row) => [
        `${row.phc_id}-${row.medicine_id}`,
        row,
      ])
    );
    if (asOfDate) {
      const groups = new Map();
      for (const batch of batchResult.rows) {
        const key = `${batch.phc_id}-${batch.medicine_id}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(batch);
      }

      for (const [key, batches] of groups) {
        const inventoryRow = inventoryByPhcMedicine.get(key);
        batchesByPhcMedicine.set(
          key,
          projectBatchWaste(
            batches,
            Number(inventoryRow?.avg_daily_consumption || 0),
            asOfDate
          )
        );
      }
    }

    const destinations = inventory.filter((item) => {
      return item.risk_level !== "LOW";
    });

    const sources = inventory.filter((item) => {
      const donorBatches =
        batchesByPhcMedicine.get(`${item.phc_id}-${item.medicine_id}`) || [];
      const donorFloor = Math.ceil(
        Math.max(
          2 *
            Number(item.lead_time_days) *
            Number(item.avg_daily_consumption),
          Number(item.minimum_stock)
        )
      );
      return (
        Number(item.current_stock) > donorFloor ||
        donorBatches.some((batch) => batch.projected_waste > 0)
      );
    });

    const candidates = [];

    for (const destination of destinations) {
      const destinationRisk = destination;
      const destinationStock = Number(destination.current_stock);
      const destinationMinimum = Number(destination.minimum_stock);
      const destinationTarget = Math.ceil(
        3 *
          Number(destination.lead_time_days) *
          Number(destination.avg_daily_consumption)
      );
      const destinationNeed = Math.max(
        destinationTarget - destinationStock,
        0
      );
      if (destinationNeed <= 0) continue;

      for (const source of sources) {
        if (
          source.phc_id === destination.phc_id ||
          source.medicine_id !== destination.medicine_id
        ) {
          continue;
        }

        const distance = haversineDistance(
          Number(source.latitude),
          Number(source.longitude),
          Number(destination.latitude),
          Number(destination.longitude)
        );

        if (distance > 250) {
          continue;
        }

        const sourceStock = Number(source.current_stock);
        const sourceMinimum = Number(source.minimum_stock);
        const sourceFloor = Math.ceil(
          Math.max(
            2 *
              Number(source.lead_time_days) *
              Number(source.avg_daily_consumption),
            sourceMinimum
          )
        );
        const sourceSurplus = Math.max(
          Math.floor(sourceStock - sourceFloor),
          0
        );

        const donorBatches =
          batchesByPhcMedicine.get(
            `${source.phc_id}-${source.medicine_id}`
          ) || [];

        for (const batch of donorBatches) {
          const plan = planExpiryAwareBatch({
            batch,
            donorSurplus: sourceSurplus,
            destinationNeed,
            receiverDailyDemand: Number(
              destination.avg_daily_consumption
            ),
          });
          if (!plan) continue;

          const distanceKm = Number(distance.toFixed(1));
          candidates.push({
            source_phc: source.phc_id,
            source_phc_name: source.phc_name,
            source_district: source.district,
            destination_phc: destination.phc_id,
            destination_phc_name: destination.phc_name,
            destination_district: destination.district,
            medicine_id: destination.medicine_id,
            medicine_name: destination.medicine_name,
            unit: destination.unit,
            source_stock: sourceStock,
            destination_stock: destinationStock,
            source_minimum: sourceMinimum,
            destination_minimum: destinationMinimum,
            quantity: plan.quantity,
            distance_km: distanceKm,
            shortage_risk_pct: destinationRisk.shortage_risk_pct,
            risk_level: destinationRisk.risk_level,
            days_remaining: destinationRisk.days_remaining,
            avg_daily_consumption: Number(
              destination.avg_daily_consumption
            ),
            lead_time_days: Number(destination.lead_time_days),
            batch_no: batch.batch_no,
            expiry_date: batch.expiry_date,
            projected_waste_avoided: plan.projected_waste_avoided,
            reason: transferReason(batch, plan),
            match_score: scoreTransferMatch({
              shortageRiskPct: destinationRisk.shortage_risk_pct,
              distanceKm,
              quantity: plan.quantity,
              projectedWasteAvoided: plan.projected_waste_avoided,
            }),
          });
          break;
        }
      }
    }

    const uniqueRecommendations = [];
    const usedDestinations = new Set();
    const remainingSurplus = new Map();
    const remainingBatches = new Map();

    candidates.sort(
      (a, b) =>
        b.match_score - a.match_score ||
        b.shortage_risk_pct - a.shortage_risk_pct ||
        a.distance_km - b.distance_km
    );

    for (const recommendation of candidates) {
      const key = `${recommendation.destination_phc}-${recommendation.medicine_id}`;

      if (usedDestinations.has(key)) {
        continue;
      }

      const donorKey = `${recommendation.source_phc}-${recommendation.medicine_id}`;
      const source = inventory.find(
        (item) =>
          item.phc_id === recommendation.source_phc &&
          item.medicine_id === recommendation.medicine_id
      );
      const donorBatches = batchesByPhcMedicine.get(donorKey) || [];
      if (!source || donorBatches.length === 0) continue;

      if (!remainingSurplus.has(donorKey)) {
        const donorFloor = Math.ceil(
          Math.max(
            2 *
              Number(source.lead_time_days) *
              Number(source.avg_daily_consumption),
            Number(source.minimum_stock)
          )
        );
        remainingSurplus.set(
          donorKey,
          Math.max(Math.floor(Number(source.current_stock) - donorFloor), 0)
        );
      }

      const destination = inventory.find(
        (item) =>
          item.phc_id === recommendation.destination_phc &&
          item.medicine_id === recommendation.medicine_id
      );
      if (!destination) continue;
      const destinationTarget = Math.ceil(
        3 *
          Number(destination.lead_time_days) *
          Number(destination.avg_daily_consumption)
      );
      const currentNeed = Math.max(
        destinationTarget - Number(destination.current_stock),
        0
      );
      let selectedBatch = null;
      let selectedBatchState = null;
      let plan = null;

      for (const candidateBatch of donorBatches) {
        const batchKey = `${donorKey}-${candidateBatch.batch_no}`;
        if (!remainingBatches.has(batchKey)) {
          remainingBatches.set(batchKey, {
            quantity: Number(candidateBatch.quantity),
            projected_waste: Number(candidateBatch.projected_waste),
            days_to_expiry: Number(candidateBatch.days_to_expiry),
            batch_no: candidateBatch.batch_no,
            expiry_date: candidateBatch.expiry_date,
          });
        }

        const availableBatch = remainingBatches.get(batchKey);
        const candidatePlan = planExpiryAwareBatch({
          batch: availableBatch,
          donorSurplus: remainingSurplus.get(donorKey),
          destinationNeed: currentNeed,
          receiverDailyDemand: Number(destination.avg_daily_consumption),
        });
        if (!candidatePlan) continue;

        selectedBatch = candidateBatch;
        selectedBatchState = availableBatch;
        plan = candidatePlan;
        break;
      }

      if (!selectedBatch || !selectedBatchState || !plan) continue;

      const batchKey = `${donorKey}-${selectedBatch.batch_no}`;
      recommendation.batch_no = selectedBatch.batch_no;
      recommendation.expiry_date = selectedBatch.expiry_date;
      recommendation.quantity = plan.quantity;
      recommendation.projected_waste_avoided =
        plan.projected_waste_avoided;
      recommendation.reason = transferReason(selectedBatch, plan);
      recommendation.match_score = scoreTransferMatch({
        shortageRiskPct: recommendation.shortage_risk_pct,
        distanceKm: recommendation.distance_km,
        quantity: plan.quantity,
        projectedWasteAvoided: plan.projected_waste_avoided,
      });
      recommendation.procurement_context =
        `Procurement planning covers ${
          Number(destination.lead_time_days) + REVIEW_PERIOD_DAYS
        } days at ${
          Number(destination.avg_daily_consumption)
        } units per day, plus ${Number(destination.minimum_stock)} safety-stock units. ` +
        `The procurement plan subtracts these ${plan.quantity} proposed transfer units from its order quantity.`;

      remainingSurplus.set(
        donorKey,
        Math.max(
          remainingSurplus.get(donorKey) -
            (plan.quantity - plan.projected_waste_avoided),
          0
        )
      );
      remainingBatches.set(batchKey, {
        ...selectedBatchState,
        quantity: selectedBatchState.quantity - plan.quantity,
        projected_waste:
          selectedBatchState.projected_waste -
          plan.projected_waste_avoided,
      });
      usedDestinations.add(key);
      uniqueRecommendations.push(recommendation);

      if (uniqueRecommendations.length >= limit) {
        break;
      }
    }

    const enriched = await Promise.all(
      uniqueRecommendations.map(async (recommendation) => {
        const explanation = await generateAIExplanation(recommendation);

        return {
          ...recommendation,
          explanation,
        };
      })
    );

    res.json({
      count: enriched.length,
      generated_at: new Date().toISOString(),
      recommendations: enriched,
    });
  } catch (error) {
    console.error("Recommendation error:", error);

    res.status(500).json({
      error: "Failed to generate redistribution recommendations",
      details: error.message,
    });
  }
}