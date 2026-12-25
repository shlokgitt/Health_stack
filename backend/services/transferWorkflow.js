export const TRANSFER_ACTIONS = Object.freeze({
  OFFER_PARTIAL: "offer_partial",
  ACCEPT_OFFER: "accept_offer",
  DECLINE_OFFER: "decline_offer",
  APPROVE: "approve",
  UNABLE_TO_FULFILL: "unable_to_fulfill",
  CANCEL: "cancel",
});

export function getTransferParticipant(user, transfer) {
  if (user?.role !== "PHC") return null;
  if (user?.phc_id === transfer?.destination_phc) return "requester";
  if (user?.phc_id === transfer?.source_phc) return "donor";
  return null;
}

export function canPerformTransferAction(user, transfer, action) {
  const participant = getTransferParticipant(user, transfer);
  if (!participant) return false;
  if (action === TRANSFER_ACTIONS.CANCEL) {
    return participant === "requester" && transfer.status === "proposed";
  }
  if (action === TRANSFER_ACTIONS.OFFER_PARTIAL) {
    return participant === "donor" && transfer.status === "proposed";
  }
  if (
    action === TRANSFER_ACTIONS.ACCEPT_OFFER ||
    action === TRANSFER_ACTIONS.DECLINE_OFFER
  ) {
    return participant === "requester" && transfer.status === "partial_offered";
  }
  if (action === TRANSFER_ACTIONS.APPROVE) {
    return (
      participant === "donor" &&
      ["proposed", "requester_accepted"].includes(transfer.status)
    );
  }
  if (action === TRANSFER_ACTIONS.UNABLE_TO_FULFILL) {
    return (
      participant === "donor" &&
      ["proposed", "partial_offered"].includes(transfer.status)
    );
  }
  return false;
}

export function validatePositiveInteger(value) {
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity > 0 ? quantity : null;
}

export function validateE164Phone(value) {
  return typeof value === "string" && /^\+[1-9]\d{7,14}$/.test(value);
}

export function isPhoneAllowlisted(phone, rawAllowlist = process.env.ALLOWED_NOTIFY_PHONES) {
  if (!rawAllowlist || !String(rawAllowlist).trim()) return true;
  const normalized = String(phone || "").trim();
  const allowed = String(rawAllowlist)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return allowed.includes(normalized);
}

export function validateDeliveryWithinHours(value) {
  if (value === undefined || value === null || value === "") return null;
  const hours = Number(value);
  return Number.isSafeInteger(hours) && hours >= 1 && hours <= 168
    ? hours
    : null;
}

export function buildDispatchMessage({
  transferId,
  medicine,
  quantity,
  unit,
  batchNo,
  expiryDate,
  pickupLocation,
  pickupCoordinates,
  dropoffLocation,
  dropoffCoordinates,
  driverName,
  deliveryWithinHours,
  pickupWindowStart,
  pickupWindowEnd,
  contactPhone,
  instructions,
}) {
  const lines = [
    `Health Help — Medicine Dispatch #${transferId}`,
    driverName ? `Assigned worker: ${driverName}` : null,
    `Item: ${medicine} — ${quantity} ${unit || "units"}${batchNo ? ` (Batch ${batchNo}${expiryDate ? `, exp ${expiryDate}` : ""})` : ""}`,
    `Pickup: ${pickupLocation}`,
    pickupCoordinates &&
    Number.isFinite(Number(pickupCoordinates.latitude)) &&
    Number.isFinite(Number(pickupCoordinates.longitude))
      ? `Pickup map: https://maps.google.com/?q=${Number(pickupCoordinates.latitude)},${Number(pickupCoordinates.longitude)}`
      : null,
    `Deliver to: ${dropoffLocation}`,
    dropoffCoordinates &&
    Number.isFinite(Number(dropoffCoordinates.latitude)) &&
    Number.isFinite(Number(dropoffCoordinates.longitude))
      ? `Drop-off map: https://maps.google.com/?q=${Number(dropoffCoordinates.latitude)},${Number(dropoffCoordinates.longitude)}`
      : null,
    deliveryWithinHours
      ? `Deadline: Within ${deliveryWithinHours} hour${deliveryWithinHours === 1 ? "" : "s"}`
      : null,
    pickupWindowStart && pickupWindowEnd
      ? `Window: ${new Date(pickupWindowStart).toLocaleString()} – ${new Date(pickupWindowEnd).toLocaleString()}`
      : null,
    contactPhone ? `PHC contact: ${contactPhone}` : null,
    instructions ? `Notes: ${instructions}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

export function buildTransferNotification(transfer, phcId) {
  const unit = transfer.unit || "units";
  const medicine = transfer.medicine_name || transfer.medicine_id;
  const requestedQty = Number(transfer.requested_quantity || transfer.quantity);
  const offeredQty =
    transfer.offered_quantity != null ? Number(transfer.offered_quantity) : null;
  const finalQty = Number(transfer.quantity);
  const deliveryStatus = transfer.delivery_status || null;
  const notificationStatus = transfer.notification_status || null;

  if (phcId === transfer.source_phc) {
    const requester = transfer.destination_phc_name || transfer.destination_phc;
    if (transfer.status === "proposed") {
      return {
        role: "donor",
        category: "incoming_request",
        requires_action: true,
        headline: `Request from ${requester}`,
        summary: `${requester} requested ${requestedQty} ${unit} of ${medicine}.`,
      };
    }
    if (transfer.status === "requester_accepted") {
      return {
        role: "donor",
        category: "confirm_offer",
        requires_action: true,
        headline: `Offer accepted by ${requester}`,
        summary: `${requester} accepted your offer of ${offeredQty} ${unit} of ${medicine}. Confirm to complete transfer.`,
      };
    }
    if (transfer.status === "approved") {
      if (!deliveryStatus) {
        return {
          role: "donor",
          category: "assign_delivery",
          requires_action: true,
          headline: `Assign delivery · ${requester}`,
          summary: `Transfer of ${finalQty} ${unit} of ${medicine} is approved. Assign delivery details.`,
        };
      }
      if (notificationStatus === "failed") {
        return {
          role: "donor",
          category: "delivery_issue",
          requires_action: true,
          headline: `Delivery notification failed`,
          summary: `WhatsApp alert failed for ${medicine} (${finalQty} ${unit}) to ${requester}. Retry assignment.`,
        };
      }
      return {
        role: "donor",
        category: "delivery_update",
        requires_action: false,
        headline: `Delivery ${deliveryStatus.replaceAll("_", " ")}`,
        summary: `${finalQty} ${unit} of ${medicine} to ${requester}.`,
      };
    }
    if (transfer.status === "partial_offered") {
      return {
        role: "donor",
        category: "waiting",
        requires_action: false,
        headline: `Partial offer sent to ${requester}`,
        summary: `Offered ${offeredQty} of ${requestedQty} ${unit} of ${medicine}. Awaiting reply.`,
      };
    }
    if (transfer.status === "offer_declined") {
      return {
        role: "donor",
        category: "update",
        requires_action: false,
        headline: `Offer declined by ${requester}`,
        summary: `${requester} declined your offer of ${offeredQty} ${unit} of ${medicine}.`,
      };
    }
    if (transfer.status === "cancelled") {
      return {
        role: "donor",
        category: "update",
        requires_action: false,
        headline: `Request cancelled by ${requester}`,
        summary: `${requester} cancelled the request for ${requestedQty} ${unit} of ${medicine}.`,
      };
    }
    return {
      role: "donor",
      category: "update",
      requires_action: false,
      headline: `Marked unable to fulfill`,
      summary: `Request from ${requester} for ${requestedQty} ${unit} of ${medicine} was closed.`,
    };
  }

  if (phcId === transfer.destination_phc) {
    const donor = transfer.source_phc_name || transfer.source_phc;
    if (transfer.status === "partial_offered") {
      return {
        role: "requester",
        category: "partial_offer",
        requires_action: true,
        headline: `Partial offer from ${donor}`,
        summary: `${donor} can provide ${offeredQty} of ${requestedQty} ${unit} of ${medicine}.${transfer.offer_message ? ` "${transfer.offer_message}"` : ""}`,
      };
    }
    if (transfer.status === "approved") {
      const deliveryLabel = deliveryStatus
        ? ` Delivery: ${deliveryStatus.replaceAll("_", " ")}.`
        : " Awaiting delivery assignment.";
      return {
        role: "requester",
        category: "approved",
        requires_action: deliveryStatus === "picked_up",
        headline: `${donor} approved your request`,
        summary: `${finalQty} ${unit} of ${medicine} approved.${deliveryLabel}`,
      };
    }
    if (transfer.status === "rejected") {
      return {
        role: "requester",
        category: "unable_to_fulfill",
        requires_action: false,
        headline: `${donor} unable to fulfill`,
        summary: `Request for ${requestedQty} ${unit} of ${medicine} could not be met.${transfer.unable_reason ? ` Reason: ${transfer.unable_reason}` : ""}`,
      };
    }
    if (transfer.status === "requester_accepted") {
      return {
        role: "requester",
        category: "waiting",
        requires_action: false,
        headline: `Awaiting final approval · ${donor}`,
        summary: `You accepted ${offeredQty} ${unit} of ${medicine}. Waiting for ${donor} to confirm.`,
      };
    }
    if (transfer.status === "proposed") {
      return {
        role: "requester",
        category: "waiting",
        requires_action: false,
        headline: `Request sent to ${donor}`,
        summary: `Waiting for ${donor} to review ${requestedQty} ${unit} of ${medicine}.`,
      };
    }
    return {
      role: "requester",
      category: "update",
      requires_action: false,
      headline: `Request ${transfer.status.replaceAll("_", " ")}`,
      summary: `${requestedQty} ${unit} of ${medicine} with ${donor}.`,
    };
  }

  return null;
}
