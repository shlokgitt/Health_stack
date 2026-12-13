// Expiry intelligence: projected waste per batch using FEFO
// (first-expired, first-out).
//
// Stock is dispensed from the batch that expires first. A batch can only be
// used up to its expiry date, so units that expected demand will not reach
// before then are projected waste.
//
//   capacity_k = daily_demand * days_to_expiry_k
//   consumed_k = min(qty_k, max(capacity_k - consumed_by_earlier_batches, 0))
//   waste_k    = qty_k - consumed_k

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// "YYYY-MM-DD" -> days since epoch (timezone safe)
function dayNumber(isoDate) {
  const [y, m, d] = String(isoDate).slice(0, 10).split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function daysBetween(fromIso, toIso) {
  return dayNumber(toIso) - dayNumber(fromIso);
}

export function riskForBatch({ daysToExpiry, wasteUnits }) {
  if (daysToExpiry <= 0) return "EXPIRED";
  if (wasteUnits <= 0) return "OK";
  if (daysToExpiry <= 30) return "HIGH";
  if (daysToExpiry <= 90) return "MEDIUM";
  return "LOW";
}

export function actionForRisk(risk) {
  switch (risk) {
    case "EXPIRED":
      return "Quarantine and dispose. Do not dispense.";
    case "HIGH":
      return "Transfer surplus to a PHC that can use it, and dispense this batch first.";
    case "MEDIUM":
      return "Dispense this batch first (FEFO). Consider a transfer if demand stays low.";
    case "LOW":
      return "Dispense this batch before newer ones and review the order size.";
    default:
      return "No action needed.";
  }
}

/**
 * @param {Array<{batch_no, quantity, expiry_date}>} batches  one PHC + medicine
 * @param {number} dailyDemand  expected units per day
 * @param {string} asOfDate     "YYYY-MM-DD" (latest date in the data)
 */
export function projectBatchWaste(batches, dailyDemand, asOfDate) {
  const demand = Math.max(Number(dailyDemand) || 0, 0);

  const sorted = [...batches].sort((a, b) =>
    String(a.expiry_date).localeCompare(String(b.expiry_date))
  );

  let consumedSoFar = 0;

  return sorted.map((batch) => {
    const quantity = Number(batch.quantity);
    const daysToExpiry = daysBetween(asOfDate, batch.expiry_date);

    const capacity = demand * Math.max(daysToExpiry, 0);
    const available = Math.max(capacity - consumedSoFar, 0);
    const consumed = Math.min(quantity, available);
    consumedSoFar += consumed;

    const wasteUnits = Math.round(quantity - consumed);
    const risk = riskForBatch({ daysToExpiry, wasteUnits });

    return {
      ...batch,
      quantity,
      days_to_expiry: daysToExpiry,
      projected_consumed: Math.round(consumed),
      projected_waste: wasteUnits,
      waste_pct: quantity > 0 ? Math.round((wasteUnits / quantity) * 100) : 0,
      risk_level: risk,
      action: actionForRisk(risk),
    };
  });
}