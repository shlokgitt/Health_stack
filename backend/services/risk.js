export function calculateStockoutRisk({
  currentStock,
  avgDailyConsumption,
  leadTimeDays,
}) {
  const demand = Number(avgDailyConsumption);
  const stock = Number(currentStock);
  const leadTime = Number(leadTimeDays);

  if (demand <= 0) {
    return {
      days_remaining: null,
      risk_level: "LOW",
      shortage_risk_pct: 0,
    };
  }

  const daysRemaining = stock / demand;
  let riskLevel = "LOW";
  let shortageRiskPct = 5;

  if (daysRemaining < leadTime) {
    riskLevel = "CRITICAL";
    shortageRiskPct = 90;
  } else if (daysRemaining < 2 * leadTime) {
    riskLevel = "HIGH";
    shortageRiskPct = 65;
  } else if (daysRemaining < 3 * leadTime) {
    riskLevel = "WARNING";
    shortageRiskPct = 35;
  }

  return {
    days_remaining: Number(daysRemaining.toFixed(1)),
    risk_level: riskLevel,
    shortage_risk_pct: shortageRiskPct,
  };
}

export function toUiLevel(riskLevel) {
  if (riskLevel === "CRITICAL") return "CRITICAL";
  if (riskLevel === "HIGH" || riskLevel === "WARNING") return "WARNING";
  return "LOW_RISK";
}
