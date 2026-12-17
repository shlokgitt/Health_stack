export function planExpiryAwareBatch({
  batch,
  donorSurplus,
  destinationNeed,
  receiverDailyDemand,
}) {
  const daysToExpiry = Number(batch.days_to_expiry);
  const batchQuantity = Math.max(Number(batch.quantity) || 0, 0);
  const projectedWaste = Math.max(Number(batch.projected_waste) || 0, 0);
  const recipientCapacity = Math.floor(
    Math.max(Number(receiverDailyDemand) || 0, 0) * Math.max(daysToExpiry, 0)
  );

  if (daysToExpiry <= 0 || batchQuantity <= 0 || recipientCapacity <= 0) {
    return null;
  }

  const quantity = Math.min(
    batchQuantity,
    Math.max(Number(donorSurplus) || 0, 0) + projectedWaste,
    Math.max(Number(destinationNeed) || 0, 0),
    recipientCapacity
  );

  if (quantity <= 0) return null;

  return {
    quantity,
    projected_waste_avoided: Math.min(quantity, projectedWaste),
  };
}

export function findEarliestFeasibleBatch({
  batches,
  donorSurplus,
  destinationNeed,
  receiverDailyDemand,
}) {
  const orderedBatches = [...batches].sort(
    (a, b) =>
      a.expiry_date.localeCompare(b.expiry_date) ||
      String(a.batch_no).localeCompare(String(b.batch_no))
  );

  for (const batch of orderedBatches) {
    const plan = planExpiryAwareBatch({
      batch,
      donorSurplus,
      destinationNeed,
      receiverDailyDemand,
    });
    if (plan) return { batch, plan };
  }

  return null;
}

export function scoreTransferMatch({
  shortageRiskPct,
  distanceKm,
  quantity,
  projectedWasteAvoided,
}) {
  const urgency = Math.min(Math.max(Number(shortageRiskPct) || 0, 0), 100);
  const distanceFit = 1 - Math.min(Math.max(Number(distanceKm) || 0, 0), 250) / 250;
  const expiryFit =
    quantity > 0 ? Math.min(projectedWasteAvoided / quantity, 1) : 0;

  return Math.round((urgency * 0.6 + expiryFit * 25 + distanceFit * 15) * 10) / 10;
}

export function transferReason(batch, plan) {
  if (plan.projected_waste_avoided > 0) {
    return `Transfer ${plan.quantity} units from batch ${batch.batch_no} (expires ${batch.expiry_date}); up to ${plan.projected_waste_avoided} projected-waste units are avoided, and the receiving PHC is forecast to use the transfer before expiry.`;
  }

  return `Transfer ${plan.quantity} units from batch ${batch.batch_no} (expires ${batch.expiry_date}); the receiving PHC is forecast to use the transfer before expiry.`;
}
