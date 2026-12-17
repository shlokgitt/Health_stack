export const REVIEW_PERIOD_DAYS = 7;

export function calculateOrderQuantity({
  dailyDemand,
  leadTimeDays,
  reviewPeriodDays,
  safetyStock,
  currentStock,
  incomingApproved,
  redistributionCovered,
}) {
  const target =
    Number(dailyDemand) *
      (Number(leadTimeDays) + Number(reviewPeriodDays)) +
    Number(safetyStock);

  return Math.ceil(
    target -
      Number(currentStock) -
      Number(incomingApproved) -
      Number(redistributionCovered)
  );
}
