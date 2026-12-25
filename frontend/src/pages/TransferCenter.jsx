import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AdminTransferOversight from "./AdminTransferOversight.jsx";
import { CardGridSkeleton } from "../components/Skeleton.jsx";
import {
  acceptPartialOffer,
  addTransferComment,
  approveTransfer,
  assignTransferDelivery,
  cancelTransferRequest,
  createSurplusOffer,
  createTransferRequest,
  declinePartialOffer,
  getInventoryForPhc,
  getMySurplusBatches,
  getPhcs,
  getRecommendations,
  getSurplusOffers,
  getTransferDetail,
  getTransferInbox,
  getTransferOutbox,
  markUnableToFulfill,
  offerPartialTransfer,
  updateDeliveryStatus,
  withdrawSurplusOffer,
} from "../services/api.js";

function haversineKm(lat1, lon1, lat2, lon2) {
  const values = [lat1, lon1, lat2, lon2].map(Number);
  if (!values.every(Number.isFinite)) return null;
  const [aLat, aLon, bLat, bLon] = values;
  const rad = (v) => (v * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return Number((6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))).toFixed(1));
}

function messageFrom(error, fallback) {
  return error.response?.data?.error || error.message || fallback;
}

const DELIVERY_HOUR_PRESETS = [2, 4, 6, 12, 24, 48];

function normalizePhoneDigits(phone) {
  return String(phone || "").replace(/[^\d]/g, "");
}

function buildClientDispatchMessage(transfer, form = {}) {
  const quantity = transfer.quantity || transfer.requested_quantity;
  const driverName = String(form.driver_name || "").trim();
  const hours = Number(form.delivery_within_hours) || 4;
  const pickupLocation = [
    transfer.source_phc_name,
    transfer.source_district,
    transfer.source_state,
  ]
    .filter(Boolean)
    .join(", ");
  const dropoffLocation = [
    transfer.destination_phc_name,
    transfer.destination_district,
    transfer.destination_state,
  ]
    .filter(Boolean)
    .join(", ");
  const hasSourceCoords =
    transfer.source_latitude != null &&
    transfer.source_longitude != null &&
    Number.isFinite(Number(transfer.source_latitude)) &&
    Number.isFinite(Number(transfer.source_longitude));
  const hasDestCoords =
    transfer.destination_latitude != null &&
    transfer.destination_longitude != null &&
    Number.isFinite(Number(transfer.destination_latitude)) &&
    Number.isFinite(Number(transfer.destination_longitude));
  const lines = [
    `Health Help — Medicine Dispatch #${transfer.transfer_id}`,
    driverName ? `Assigned worker: ${driverName}` : null,
    `Item: ${transfer.medicine_name} — ${quantity} ${transfer.unit || "units"}${transfer.batch_no ? ` (Batch ${transfer.batch_no}${transfer.expiry_date ? `, exp ${transfer.expiry_date}` : ""})` : ""}`,
    `Pickup: ${pickupLocation}`,
    hasSourceCoords
      ? `Pickup map: https://maps.google.com/?q=${Number(transfer.source_latitude)},${Number(transfer.source_longitude)}`
      : null,
    `Deliver to: ${dropoffLocation}`,
    hasDestCoords
      ? `Drop-off map: https://maps.google.com/?q=${Number(transfer.destination_latitude)},${Number(transfer.destination_longitude)}`
      : null,
    `Deadline: Within ${hours} hour${hours === 1 ? "" : "s"}`,
    form.contact_phone ? `PHC contact: ${form.contact_phone}` : null,
    form.instructions ? `Notes: ${form.instructions}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

function buildWhatsAppHref(phone, text) {
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function buildSmsHref(phone, text) {
  const trimmed = String(phone || "").trim();
  const digits = normalizePhoneDigits(trimmed);
  if (digits.length < 8 || digits.length > 15) return null;
  const target = trimmed.startsWith("+") ? `+${digits}` : digits;
  return `sms:${target}?body=${encodeURIComponent(text)}`;
}

export default function TransferCenter() {
  const { user } = useAuth();
  if (["DISTRICT_ADMIN", "STATE_ADMIN"].includes(user?.role)) {
    return <AdminTransferOversight />;
  }
  return <PhcTransferCenter user={user} />;
}

function PhcTransferCenter({ user }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [inbox, setInbox] = useState([]);
  const [outbox, setOutbox] = useState([]);
  const [surplusOffers, setSurplusOffers] = useState([]);
  const [myBatches, setMyBatches] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [inventoryRows, setInventoryRows] = useState([]);
  const [activePhcs, setActivePhcs] = useState([]);
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [requestQuantities, setRequestQuantities] = useState({});
  const [partialQuantities, setPartialQuantities] = useState({});
  const [partialMessages, setPartialMessages] = useState({});
  const [offerReplies, setOfferReplies] = useState({});
  const [unableReasons, setUnableReasons] = useState({});
  const [directMedicine, setDirectMedicine] = useState("");
  const [directDonor, setDirectDonor] = useState("");
  const [directQuantity, setDirectQuantity] = useState("");
  const [directMessage, setDirectMessage] = useState("");
  const [surplusBatch, setSurplusBatch] = useState("");
  const [surplusQuantity, setSurplusQuantity] = useState("");
  const [comment, setComment] = useState("");
  const [deliveryForms, setDeliveryForms] = useState({});
  const [dispatchModalTransfer, setDispatchModalTransfer] = useState(null);
  const [dispatchSavedNotice, setDispatchSavedNotice] = useState("");
  const [dispatchSavedIds, setDispatchSavedIds] = useState({});

  const refresh = useCallback(async () => {
    try {
      const [incoming, outgoing, offers, batches, matches, inventory, phcs] =
        await Promise.all([
          getTransferInbox(),
          getTransferOutbox(),
          getSurplusOffers(),
          getMySurplusBatches(),
          getRecommendations({ limit: 30 }),
          getInventoryForPhc(user.phc_id),
          getPhcs(true),
        ]);
      setInbox(incoming.transfers || []);
      setOutbox(outgoing.transfers || []);
      setSurplusOffers(offers.offers || []);
      setMyBatches(batches.batches || []);
      setRecommendations(matches.recommendations || []);
      setInventoryRows(inventory || []);
      setActivePhcs(phcs || []);
      setError("");
    } catch (requestError) {
      setError(messageFrom(requestError, "Unable to load transfer center"));
    } finally {
      setLoading(false);
    }
  }, [user?.phc_id]);

  useEffect(() => {
    refresh();
    const intervalId = window.setInterval(refresh, 30000);
    return () => window.clearInterval(intervalId);
  }, [refresh]);

  const linkedTransferId = searchParams.get("transfer");
  useEffect(() => {
    if (!linkedTransferId) return;
    const id = Number(linkedTransferId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    getTransferDetail(id)
      .then(setDetails)
      .catch((requestError) =>
        setError(messageFrom(requestError, "Unable to load transfer details"))
      );
  }, [linkedTransferId]);

  async function perform(key, action) {
    try {
      setBusy(key);
      setError("");
      setNotice("");
      await action();
      await refresh();
      setNotice("Transfer information updated.");
      if (details) {
        setDetails(await getTransferDetail(details.transfer.transfer_id));
      }
    } catch (requestError) {
      setError(messageFrom(requestError, "The transfer action failed"));
    } finally {
      setBusy("");
    }
  }

  async function openDetails(transferId) {
    try {
      setDetails(await getTransferDetail(transferId));
      setSearchParams({ transfer: String(transferId) }, { replace: true });
    } catch (requestError) {
      setError(messageFrom(requestError, "Unable to load transfer details"));
    }
  }

  function closeDetails() {
    setDetails(null);
    if (searchParams.has("transfer")) {
      const next = new URLSearchParams(searchParams);
      next.delete("transfer");
      setSearchParams(next, { replace: true });
    }
  }

  async function submitComment(transferId) {
    if (!comment.trim()) return;
    await perform(`comment-${transferId}`, async () => {
      await addTransferComment(transferId, comment.trim());
      setComment("");
    });
  }

  async function approveAndOpenDispatch(transferId) {
    try {
      setBusy(`approve-${transferId}`);
      setError("");
      setNotice("");
      setDispatchSavedNotice("");
      await approveTransfer(transferId);
      await refresh();
      const fresh = await getTransferDetail(transferId);
      closeDetails();
      setDispatchModalTransfer(fresh.transfer);
      setDeliveryForms((current) => ({
        ...current,
        [transferId]: {
          delivery_within_hours: 4,
          ...current[transferId],
        },
      }));
      setNotice(
        `Transfer #${transferId} approved. Assign the authorized delivery worker below.`
      );
    } catch (requestError) {
      setError(messageFrom(requestError, "The transfer approval failed"));
    } finally {
      setBusy("");
    }
  }

  async function handleDeliveryAssignment(transfer) {
    const form = deliveryForms[transfer.transfer_id] || {};
    const driverName = String(form.driver_name || "").trim();
    const driverPhone = String(form.driver_phone || "").trim();
    const hours = Number(form.delivery_within_hours) || 4;
    if (!driverName) {
      setError("Enter the authorized delivery worker's name.");
      return false;
    }
    if (!/^\+[1-9]\d{7,14}$/.test(driverPhone)) {
      setError(
        "Enter the delivery worker's mobile number in international format (e.g. +919876543210)."
      );
      return false;
    }
    if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
      setError("Delivery deadline must be between 1 and 168 hours.");
      return false;
    }
    const start = new Date(Date.now() + 2 * 60 * 1000);
    const end = new Date(start.getTime() + hours * 60 * 60 * 1000);
    try {
      setBusy(`delivery-${transfer.transfer_id}`);
      setError("");
      setDispatchSavedNotice("");
      const response = await assignTransferDelivery(transfer.transfer_id, {
        driver_name: driverName,
        driver_phone: driverPhone,
        contact_phone: String(form.contact_phone || "").trim(),
        delivery_within_hours: hours,
        pickup_window_start: start.toISOString(),
        pickup_window_end: end.toISOString(),
        instructions: String(form.instructions || "").trim(),
      });
      await refresh();
      if (details?.transfer?.transfer_id === transfer.transfer_id) {
        setDetails(await getTransferDetail(transfer.transfer_id));
      }
      const statusText =
        response?.message ||
        "Delivery assignment saved. Use WhatsApp or SMS below to notify the worker.";
      setDispatchSavedIds((current) => ({
        ...current,
        [transfer.transfer_id]: true,
      }));
      setNotice(statusText);
      setDispatchSavedNotice(statusText);
      return true;
    } catch (requestError) {
      setError(messageFrom(requestError, "Failed to assign delivery"));
      return false;
    } finally {
      setBusy("");
    }
  }

  async function completeDispatchViaMethod(transfer, methodLabel) {
    const alreadySaved =
      Boolean(dispatchSavedIds[transfer.transfer_id]) ||
      Boolean(transfer.delivery_status);
    let saved = alreadySaved;
    if (!alreadySaved) {
      saved = await handleDeliveryAssignment(transfer);
    }
    if (!saved) return;

    const form = deliveryForms[transfer.transfer_id] || {};
    const worker = String(form.driver_name || transfer.driver_name || "").trim();
    const hours = Number(form.delivery_within_hours || transfer.delivery_within_hours) || 4;
    setDispatchModalTransfer(null);
    setDispatchSavedNotice("");
    setNotice(
      `Dispatch opened in ${methodLabel}${worker ? ` for ${worker}` : ""} (deliver within ${hours}h).`
    );
    await openDetails(transfer.transfer_id);
  }

  const requesterRecommendations = recommendations.filter(
    (recommendation) =>
      recommendation.destination_phc === user?.phc_id &&
      recommendation.source_phc !== user?.phc_id
  );
  const ownOffers = surplusOffers.filter(
    (offer) => offer.phc_id === user?.phc_id
  );
  const otherOffers = surplusOffers.filter(
    (offer) => offer.phc_id !== user?.phc_id
  );
  const myInventory = useMemo(
    () => inventoryRows.filter((row) => row.phc_id === user?.phc_id),
    [inventoryRows, user?.phc_id]
  );
  const selectedMyRow = useMemo(
    () => myInventory.find((row) => row.medicine_id === directMedicine) || null,
    [myInventory, directMedicine]
  );
  const myCalculatedNeed = selectedMyRow
    ? Math.max(
        Math.ceil(
          3 *
            Number(selectedMyRow.lead_time_days) *
            Number(selectedMyRow.avg_daily_consumption)
        ) - Number(selectedMyRow.current_stock),
        0
      )
    : 0;
  const directDonorOptions = useMemo(() => {
    if (!directMedicine || !selectedMyRow) return [];
    return activePhcs
      .filter((phc) => phc.phc_id !== user?.phc_id)
      .map((phc) => ({
        phc_id: phc.phc_id,
        phc_name: phc.name,
        district: phc.district,
        distance_km: haversineKm(
          selectedMyRow.latitude,
          selectedMyRow.longitude,
          phc.latitude,
          phc.longitude
        ),
      }))
      .filter((phc) => phc.distance_km != null && phc.distance_km <= 250)
      .sort((a, b) => a.distance_km - b.distance_km);
  }, [activePhcs, directMedicine, selectedMyRow, user?.phc_id]);
  const selectedOffer = details?.transfer;

  return (
    <div className="space-y-8 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold text-indigo-700">
            PHC coordination
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Medicine transfer center
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            Request nearby surplus, negotiate a partial quantity, and follow
            approved deliveries. Inbox updates refresh every 30 seconds.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
        >
          Refresh
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="space-y-8">
          <section className="space-y-4">
            <SectionHeading title="Incoming requests" detail="Loading requests..." />
            <CardGridSkeleton count={2} columns="lg:grid-cols-2" />
          </section>
          <section className="space-y-4">
            <SectionHeading title="Outgoing requests" detail="Loading requests..." />
            <CardGridSkeleton count={2} columns="lg:grid-cols-2" />
          </section>
        </div>
      ) : (
      <>
      <section>
        <SectionHeading
          title="Incoming requests"
          detail={`${inbox.length} request${inbox.length === 1 ? "" : "s"} need attention`}
        />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {inbox.length === 0 && (
            <EmptyState text="No incoming requests right now." />
          )}
          {inbox.map((transfer) => {
            const isBusy = busy.endsWith(`-${transfer.transfer_id}`);
            const delivery = transfer.status === "approved";
            return (
              <article
                key={transfer.transfer_id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                      {delivery
                        ? `Approved · ${
                            transfer.delivery_status
                              ? transfer.delivery_status.replaceAll("_", " ")
                              : "awaiting delivery assignment"
                          }`
                        : "Incoming request"}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold text-slate-900">
                      {transfer.medicine_name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {transfer.destination_phc_name} requests{" "}
                      {transfer.requested_quantity} {transfer.unit}
                    </p>
                  </div>
                  <StatusPill status={transfer.delivery_status || transfer.status} />
                </div>
                {transfer.offer_message && (
                  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    {transfer.offer_message}
                  </p>
                )}
                {transfer.status === "requester_accepted" && (
                  <p className="mt-3 text-sm font-medium text-emerald-800">
                    Requester accepted your offer of {transfer.offered_quantity}{" "}
                    {transfer.unit}. Confirm to apply the transfer.
                  </p>
                )}

                {transfer.status === "proposed" && (
                  <div className="mt-4 space-y-3">
                    <DonorSafetyNotice
                      transfer={transfer}
                      onFillPartial={(qty, msg) => {
                        setPartialQuantities((current) => ({
                          ...current,
                          [transfer.transfer_id]: String(qty),
                        }));
                        setPartialMessages((current) => ({
                          ...current,
                          [transfer.transfer_id]: msg,
                        }));
                      }}
                    />
                    <div className="grid gap-2 sm:grid-cols-[120px_1fr_auto]">
                      <input
                        type="number"
                        min="1"
                        max={
                          transfer.max_approvable_quantity != null
                            ? Math.min(
                                Number(transfer.max_approvable_quantity),
                                Math.max(Number(transfer.requested_quantity) - 1, 1)
                              )
                            : Math.max(Number(transfer.requested_quantity) - 1, 1)
                        }
                        value={partialQuantities[transfer.transfer_id] || ""}
                        onChange={(event) =>
                          setPartialQuantities((current) => ({
                            ...current,
                            [transfer.transfer_id]: event.target.value,
                          }))
                        }
                        aria-label="Partial quantity to offer"
                        placeholder="Partial qty"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        value={partialMessages[transfer.transfer_id] || ""}
                        onChange={(event) =>
                          setPartialMessages((current) => ({
                            ...current,
                            [transfer.transfer_id]: event.target.value,
                          }))
                        }
                        maxLength={1000}
                        aria-label="Message with partial offer"
                        placeholder="e.g. I have 25 extra units, will you need them?"
                        className="min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          (transfer.max_approvable_quantity != null &&
                            Number(transfer.max_approvable_quantity) <= 0)
                        }
                        onClick={() =>
                          perform(`offer-${transfer.transfer_id}`, async () => {
                            await offerPartialTransfer(transfer.transfer_id, {
                              quantity: partialQuantities[transfer.transfer_id],
                              message:
                                partialMessages[transfer.transfer_id]?.trim() ||
                                "",
                            });
                            setPartialMessages((current) => ({
                              ...current,
                              [transfer.transfer_id]: "",
                            }));
                          })
                        }
                        className="rounded-lg border border-indigo-200 px-3 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-50"
                      >
                        Offer partial
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          (transfer.max_approvable_quantity != null &&
                            Number(transfer.requested_quantity) >
                              Number(transfer.max_approvable_quantity))
                        }
                        onClick={() => approveAndOpenDispatch(transfer.transfer_id)}
                        className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Approve full request
                      </button>
                      <input
                        value={unableReasons[transfer.transfer_id] || ""}
                        onChange={(event) =>
                          setUnableReasons((current) => ({
                            ...current,
                            [transfer.transfer_id]: event.target.value,
                          }))
                        }
                        aria-label="Reason unable to fulfill"
                        placeholder="Reason you cannot fulfill"
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          perform(`unable-${transfer.transfer_id}`, () =>
                            markUnableToFulfill(
                              transfer.transfer_id,
                              unableReasons[transfer.transfer_id]
                            )
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
                      >
                        Unable to fulfill
                      </button>
                    </div>
                  </div>
                )}
                {transfer.status === "requester_accepted" && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => approveAndOpenDispatch(transfer.transfer_id)}
                    className="mt-4 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Confirm {transfer.offered_quantity} {transfer.unit}
                  </button>
                )}
                {delivery && transfer.delivery_status && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs leading-5 text-emerald-950">
                    <p className="font-semibold">
                      Delivery Assigned ·{" "}
                      <span className="capitalize">
                        {transfer.delivery_status.replaceAll("_", " ")}
                      </span>
                    </p>
                    <p className="mt-0.5">
                      {transfer.driver_name ? (
                        <>
                          Worker: <strong>{transfer.driver_name}</strong>
                        </>
                      ) : (
                        "Worker assigned"
                      )}
                      {transfer.delivery_within_hours
                        ? ` · Deadline: within ${transfer.delivery_within_hours}h`
                        : ""}
                      {transfer.notification_status
                        ? ` · Notification: ${transfer.notification_status}`
                        : ""}
                    </p>
                  </div>
                )}
                {delivery &&
                  (!transfer.delivery_status ||
                    transfer.notification_status === "failed") && (
                  <DeliveryAssignmentForm
                    transfer={transfer}
                    values={deliveryForms[transfer.transfer_id] || {}}
                    onChange={(values) =>
                      setDeliveryForms((current) => ({
                        ...current,
                        [transfer.transfer_id]: values,
                      }))
                    }
                    onSubmit={() => handleDeliveryAssignment(transfer)}
                    onChannelSent={(method) =>
                      completeDispatchViaMethod(transfer, method)
                    }
                    retry={transfer.notification_status === "failed"}
                    disabled={isBusy}
                  />
                )}
                <button
                  type="button"
                  onClick={() => openDetails(transfer.transfer_id)}
                  className="mt-4 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
                >
                  View request history
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <SectionHeading
          title="Outgoing requests"
          detail="Follow requests your PHC has sent"
        />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {outbox.length === 0 && (
            <EmptyState text="Your PHC has not requested a transfer yet." />
          )}
          {outbox.map((transfer) => (
            <article
              key={transfer.transfer_id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Request #{transfer.transfer_id}
                  </p>
                  <h3 className="mt-1 font-semibold text-slate-900">
                    {transfer.medicine_name} ·{" "}
                    {transfer.quantity} {transfer.unit}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    From {transfer.source_phc_name}
                  </p>
                </div>
                <StatusPill status={transfer.delivery_status || transfer.status} />
              </div>
              {transfer.status === "partial_offered" && (
                <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                  <p>
                    Donor offers {transfer.offered_quantity} {transfer.unit}.
                  </p>
                  {transfer.offer_message && <p className="mt-1">{transfer.offer_message}</p>}
                  <input
                    value={offerReplies[transfer.transfer_id] || ""}
                    onChange={(event) =>
                      setOfferReplies((current) => ({
                        ...current,
                        [transfer.transfer_id]: event.target.value,
                      }))
                    }
                    maxLength={1000}
                    aria-label="Reply to partial offer"
                    placeholder="Optional reply (e.g. Yes, please send 25 units)"
                    className="mt-3 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busy === `accept-${transfer.transfer_id}`}
                      onClick={() =>
                        perform(`accept-${transfer.transfer_id}`, () =>
                          acceptPartialOffer(
                            transfer.transfer_id,
                            offerReplies[transfer.transfer_id]?.trim() || ""
                          )
                        )
                      }
                      className="rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white"
                    >
                      Accept offer
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        perform(`decline-${transfer.transfer_id}`, () =>
                          declinePartialOffer(
                            transfer.transfer_id,
                            offerReplies[transfer.transfer_id]?.trim() || ""
                          )
                        )
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 font-semibold"
                    >
                      Decline offer
                    </button>
                  </div>
                </div>
              )}
              {transfer.status === "approved" && (
                <p className="mt-3 text-sm font-semibold text-emerald-800">
                  {transfer.source_phc_name} approved the transfer of{" "}
                  {transfer.quantity} {transfer.unit}.
                  <span className="mt-1 block text-xs font-normal text-emerald-700">
                    Delivery:{" "}
                    {transfer.delivery_status
                      ? transfer.delivery_status.replaceAll("_", " ")
                      : "awaiting delivery assignment"}
                  </span>
                </p>
              )}
              {transfer.status === "rejected" && transfer.unable_reason && (
                <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                  Donor response: {transfer.unable_reason}
                </p>
              )}
              {transfer.status === "proposed" && (
                <button
                  type="button"
                  onClick={() =>
                    perform(`cancel-${transfer.transfer_id}`, () =>
                      cancelTransferRequest(transfer.transfer_id)
                    )
                  }
                  className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel request
                </button>
              )}
              <button
                type="button"
                onClick={() => openDetails(transfer.transfer_id)}
                className="mt-3 block text-sm font-semibold text-indigo-700"
              >
                View request history
              </button>
            </article>
          ))}
        </div>
      </section>
      </>
      )}

      <section>
        <SectionHeading
          title="Request medicine from a nearby PHC"
          detail="Choose a medicine you need, pick a nearby PHC within 250 km, and send a transfer request directly."
        />
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-medium text-slate-600">
              Medicine needed
              <select
                value={directMedicine}
                onChange={(event) => {
                  setDirectMedicine(event.target.value);
                  setDirectDonor("");
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
              >
                <option value="">Choose medicine</option>
                {myInventory.map((row) => (
                  <option key={row.medicine_id} value={row.medicine_id}>
                    {row.medicine_name} (stock: {row.current_stock} {row.unit})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-600">
              Nearby donor PHC (≤ 250 km)
              <select
                value={directDonor}
                onChange={(event) => setDirectDonor(event.target.value)}
                disabled={!directMedicine}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50"
              >
                <option value="">
                  {directMedicine ? "Choose donor PHC" : "Pick medicine first"}
                </option>
                {directDonorOptions.map((donor) => (
                  <option key={donor.phc_id} value={donor.phc_id}>
                    {donor.phc_name} ({donor.district} · {donor.distance_km} km)
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-600">
              Requested quantity
              <input
                type="number"
                min="1"
                max={myCalculatedNeed > 0 ? myCalculatedNeed : undefined}
                value={directQuantity}
                onChange={(event) => setDirectQuantity(event.target.value)}
                placeholder={myCalculatedNeed > 0 ? `Up to ${myCalculatedNeed}` : "Quantity"}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
              />
            </label>

            <label className="text-xs font-medium text-slate-600">
              Note to donor PHC (optional)
              <input
                value={directMessage}
                onChange={(event) => setDirectMessage(event.target.value)}
                maxLength={1000}
                placeholder="e.g. Low stock expected in 3 days"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              {selectedMyRow
                ? myCalculatedNeed > 0
                  ? `Calculated shortage need for ${selectedMyRow.medicine_name}: up to ${myCalculatedNeed} ${selectedMyRow.unit} (current stock ${selectedMyRow.current_stock} ${selectedMyRow.unit}).`
                  : `Your PHC currently has no calculated shortage for ${selectedMyRow.medicine_name} (current stock ${selectedMyRow.current_stock} ${selectedMyRow.unit}).`
                : "Select a medicine to see your current stock and eligible nearby PHCs."}
            </p>
            <button
              type="button"
              disabled={
                busy === "direct-request" ||
                !directMedicine ||
                !directDonor ||
                !directQuantity ||
                myCalculatedNeed <= 0
              }
              onClick={() =>
                perform("direct-request", async () => {
                  await createTransferRequest({
                    donor_phc: directDonor,
                    medicine_id: directMedicine,
                    quantity: directQuantity,
                    message: directMessage.trim() || undefined,
                  });
                  setDirectQuantity("");
                  setDirectMessage("");
                })
              }
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Send request
            </button>
          </div>
        </div>
      </section>

      <section>
        <SectionHeading
          title="Recommended donor matches"
          detail="AI-assisted explanations summarize deterministic stock and expiry factors; verify the values before requesting."
        />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {requesterRecommendations.length === 0 && (
            <EmptyState text="No donor match is currently recommended for your PHC." />
          )}
          {requesterRecommendations.map((recommendation) => (
            <article
              key={`${recommendation.source_phc}-${recommendation.medicine_id}`}
              className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                    {recommendation.risk_level} shortage risk
                  </p>
                  <h3 className="mt-1 font-semibold text-slate-900">
                    {recommendation.medicine_name}
                  </h3>
                  <p className="text-sm text-slate-600">
                    Suggested donor: {recommendation.source_phc_name}
                  </p>
                </div>
                <p className="text-right text-sm font-bold text-slate-900">
                  {recommendation.quantity} {recommendation.unit}
                  <span className="block text-xs font-normal text-slate-500">
                    {recommendation.distance_km} km
                  </span>
                </p>
              </div>
              <p className="mt-3 rounded-lg bg-violet-50 p-3 text-sm leading-6 text-violet-950">
                <span className="font-semibold">AI-assisted explanation: </span>
                {recommendation.explanation?.en || recommendation.reason}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Match facts: {recommendation.shortage_risk_pct}% shortage risk;
                batch {recommendation.batch_no} expires {recommendation.expiry_date};
                {` ${recommendation.projected_waste_avoided} projected-waste units avoided.`}
              </p>
              <button
                type="button"
                disabled={busy === `request-${recommendation.source_phc}-${recommendation.medicine_id}`}
                onClick={() =>
                  perform(
                    `request-${recommendation.source_phc}-${recommendation.medicine_id}`,
                    () =>
                      createTransferRequest({
                        donor_phc: recommendation.source_phc,
                        medicine_id: recommendation.medicine_id,
                        quantity: recommendation.quantity,
                        message: `Request based on ${recommendation.risk_level.toLowerCase()} shortage recommendation`,
                      })
                  )
                }
                className="mt-4 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Request this transfer
              </button>
            </article>
          ))}
        </div>
      </section>

      <section>
        <SectionHeading
          title="Post surplus stock"
          detail="Share eligible unexpired batch stock for nearby PHCs to request."
        />
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
          {myBatches.length === 0 ? (
            <p className="text-sm text-slate-600">
              No eligible batch surplus is available above your safety-stock floor.
            </p>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row">
              <select
                value={surplusBatch}
                onChange={(event) => setSurplusBatch(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="">Choose medicine batch</option>
                {myBatches.map((batch) => (
                  <option
                    key={`${batch.medicine_id}-${batch.batch_no}`}
                    value={`${batch.medicine_id}|${batch.batch_no}`}
                  >
                    {batch.medicine_name} · batch {batch.batch_no} ·{" "}
                    {batch.safe_surplus} {batch.unit} available · expires{" "}
                    {batch.expiry_date}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="1"
                value={surplusQuantity}
                onChange={(event) => setSurplusQuantity(event.target.value)}
                placeholder="Quantity"
                aria-label="Quantity to list as surplus"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm sm:w-32"
              />
              <button
                type="button"
                onClick={() => {
                  const [medicine_id, batch_no] = surplusBatch.split("|");
                  if (!medicine_id || !batch_no || !surplusQuantity) {
                    setError("Choose a batch and enter a surplus quantity.");
                    return;
                  }
                  perform("create-surplus", async () => {
                    await createSurplusOffer({
                      medicine_id,
                      batch_no,
                      quantity: surplusQuantity,
                    });
                    setSurplusQuantity("");
                  });
                }}
                className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Publish surplus
              </button>
            </div>
          )}
        </div>
        {ownOffers.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {ownOffers.map((offer) => (
              <div
                key={offer.offer_id}
                className="flex items-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm"
              >
                <span>
                  {offer.medicine_name} · {offer.remaining_quantity} {offer.unit}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const previous = surplusOffers;
                    // Optimistic removal for responsive UI; rolls back on error
                    setSurplusOffers((current) =>
                      current.filter((item) => item.offer_id !== offer.offer_id)
                    );
                    try {
                      await withdrawSurplusOffer(offer.offer_id);
                      setNotice("Surplus listing withdrawn.");
                      refresh();
                    } catch (requestError) {
                      setSurplusOffers(previous);
                      setError(
                        messageFrom(requestError, "Failed to withdraw surplus listing")
                      );
                    }
                  }}
                  className="font-semibold text-red-700"
                >
                  Withdraw
                </button>
              </div>
            ))}
          </div>
        )}
        {otherOffers.length > 0 && (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {otherOffers.map((offer) => (
              <article
                key={offer.offer_id}
                className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4"
              >
                <p className="font-semibold text-slate-900">
                  {offer.medicine_name} · {offer.remaining_quantity} {offer.unit}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {offer.phc_name}, {offer.district}
                  {offer.distance_km != null ? ` · ${offer.distance_km} km away` : ""}
                  {" · batch expires "}
                  {offer.expiry_date}
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="number"
                    min="1"
                    max={offer.remaining_quantity}
                    value={requestQuantities[offer.offer_id] || ""}
                    onChange={(event) =>
                      setRequestQuantities((current) => ({
                        ...current,
                        [offer.offer_id]: event.target.value,
                      }))
                    }
                    aria-label={`Quantity of ${offer.medicine_name} to request`}
                    placeholder="Quantity"
                    className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      perform(`request-offer-${offer.offer_id}`, () =>
                        createTransferRequest({
                          donor_phc: offer.phc_id,
                          medicine_id: offer.medicine_id,
                          quantity: requestQuantities[offer.offer_id],
                          surplus_offer_id: offer.offer_id,
                        })
                      )
                    }
                    className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
                  >
                    Request surplus
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {selectedOffer && (
        <TransferDetail
          details={details}
          currentPhcId={user?.phc_id}
          comment={comment}
          setComment={setComment}
          onClose={closeDetails}
          onSubmitComment={() => submitComment(selectedOffer.transfer_id)}
          onApprove={() => approveAndOpenDispatch(selectedOffer.transfer_id)}
          onOfferPartial={(quantity, message) =>
            perform(`offer-${selectedOffer.transfer_id}`, () =>
              offerPartialTransfer(selectedOffer.transfer_id, { quantity, message })
            )
          }
          onAcceptOffer={(message) =>
            perform(`accept-${selectedOffer.transfer_id}`, () =>
              acceptPartialOffer(selectedOffer.transfer_id, message)
            )
          }
          onDeclineOffer={(message) =>
            perform(`decline-${selectedOffer.transfer_id}`, () =>
              declinePartialOffer(selectedOffer.transfer_id, message)
            )
          }
          onUnableToFulfill={(reason) =>
            perform(`unable-${selectedOffer.transfer_id}`, () =>
              markUnableToFulfill(selectedOffer.transfer_id, reason)
            )
          }
          onCancel={() =>
            perform(`cancel-${selectedOffer.transfer_id}`, () =>
              cancelTransferRequest(selectedOffer.transfer_id)
            )
          }
          onUpdateDelivery={(status, message) =>
            perform(`delivery-status-${selectedOffer.transfer_id}`, () =>
              updateDeliveryStatus(selectedOffer.transfer_id, status, message)
            )
          }
          onRefresh={() => openDetails(selectedOffer.transfer_id)}
          busy={busy}
        />
      )}

      {dispatchModalTransfer && (
        <DeliveryDispatchModal
          transfer={dispatchModalTransfer}
          values={deliveryForms[dispatchModalTransfer.transfer_id] || {}}
          onChange={(values) =>
            setDeliveryForms((current) => ({
              ...current,
              [dispatchModalTransfer.transfer_id]: values,
            }))
          }
          onSubmit={() => handleDeliveryAssignment(dispatchModalTransfer)}
          onChannelSent={(method) =>
            completeDispatchViaMethod(dispatchModalTransfer, method)
          }
          savedNotice={dispatchSavedNotice}
          error={error}
          disabled={busy === `delivery-${dispatchModalTransfer.transfer_id}`}
          onClose={() => {
            const wasSaved = Boolean(
              dispatchSavedIds[dispatchModalTransfer.transfer_id]
            );
            const transferId = dispatchModalTransfer.transfer_id;
            setDispatchModalTransfer(null);
            setDispatchSavedNotice("");
            if (wasSaved) {
              openDetails(transferId);
            }
          }}
        />
      )}
    </div>
  );
}

function DonorSafetyNotice({ transfer, onFillPartial }) {
  if (transfer.max_approvable_quantity == null) return null;
  const maxSafe = Number(transfer.max_approvable_quantity);
  const requested = Number(transfer.requested_quantity || transfer.quantity);
  const unit = transfer.unit || "units";
  const exceeds = requested > maxSafe;

  return (
    <div
      className={`rounded-xl border p-3 text-xs leading-5 ${
        exceeds
          ? "border-amber-200 bg-amber-50 text-amber-950"
          : "border-emerald-200 bg-emerald-50 text-emerald-950"
      }`}
    >
      <p>
        Your stock: <strong>{transfer.donor_current_stock} {unit}</strong>
        {" · "}Safety floor: <strong>{transfer.donor_floor} {unit}</strong>
        {" · "}Max safe to approve: <strong>{maxSafe} {unit}</strong>
        {transfer.earliest_batch_no
          ? ` · Batch ${transfer.earliest_batch_no} (exp ${transfer.earliest_batch_expiry})`
          : ""}
      </p>
      {exceeds && maxSafe > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span>
            Requested {requested} {unit} exceeds your safe surplus. You can offer up to{" "}
            <strong>{maxSafe} {unit}</strong> without dropping below your safety floor.
          </span>
          <button
            type="button"
            onClick={() =>
              onFillPartial(
                maxSafe,
                `I have ${maxSafe} extra ${unit} available right now. Will you need them?`
              )
            }
            className="rounded-full bg-amber-700 px-3 py-1 font-semibold text-white hover:bg-amber-800"
          >
            Fill {maxSafe} {unit} offer
          </button>
        </div>
      )}
      {maxSafe <= 0 && (
        <p className="mt-1 font-medium">
          No safe surplus is available above your safety floor. Please mark Unable to fulfill with a reason.
        </p>
      )}
    </div>
  );
}

function SectionHeading({ title, detail }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <h2 className="text-xl font-bold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500">{detail}</p>
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
      {text}
    </div>
  );
}

function StatusPill({ status }) {
  const label = (status || "open").replaceAll("_", " ");
  const color =
    status === "approved" || status === "delivered" || status === "picked_up"
      ? "bg-emerald-100 text-emerald-800"
      : status === "rejected" || status === "delivery_issue"
        ? "bg-rose-100 text-rose-800"
        : status === "partial_offered" || status === "requester_accepted"
          ? "bg-amber-100 text-amber-800"
          : "bg-slate-100 text-slate-700";
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${color}`}>
      {label}
    </span>
  );
}

function DeliveryDispatchModal({
  transfer,
  values,
  onChange,
  onSubmit,
  onChannelSent,
  savedNotice,
  error,
  disabled,
  onClose,
}) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/55 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="delivery-dispatch-title"
        className="mx-auto my-6 max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Transfer Approved · #{transfer.transfer_id}
            </p>
            <h2
              id="delivery-dispatch-title"
              className="mt-1 text-xl font-bold text-slate-900"
            >
              Assign Authorized Delivery Worker
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {transfer.medicine_name} · {transfer.quantity || transfer.requested_quantity}{" "}
              {transfer.unit} from {transfer.source_phc_name} to{" "}
              {transfer.destination_phc_name}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
          >
            {error}
          </div>
        )}
        {savedNotice && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
          >
            {savedNotice}
          </div>
        )}

        <DeliveryAssignmentForm
          transfer={transfer}
          values={values}
          onChange={onChange}
          onSubmit={onSubmit}
          onChannelSent={onChannelSent}
          retry={false}
          disabled={disabled}
          insideModal
        />

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            {savedNotice ? "Done" : "Skip for now — assign later"}
          </button>
        </div>
      </section>
    </div>
  );
}

function DeliveryAssignmentForm({
  transfer,
  values,
  onChange,
  onSubmit,
  onChannelSent,
  retry,
  disabled,
  insideModal = false,
}) {
  const [copied, setCopied] = useState(false);
  const update = (key, value) => onChange({ ...values, [key]: value });
  const selectedHours = Number(values.delivery_within_hours) || 4;
  const dispatchMessage = buildClientDispatchMessage(transfer, {
    ...values,
    delivery_within_hours: selectedHours,
  });
  const whatsAppHref = buildWhatsAppHref(values.driver_phone, dispatchMessage);
  const smsHref = buildSmsHref(values.driver_phone, dispatchMessage);

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(dispatchMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className={`mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 ${
        insideModal ? "p-4" : "p-4"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-slate-900">
          {insideModal ? "Delivery details" : "Assign delivery"}
        </h4>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
          Safe device dispatch
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-slate-700">
          Authorized worker name
          <input
            type="text"
            maxLength={120}
            value={values.driver_name || ""}
            onChange={(event) => update("driver_name", event.target.value)}
            placeholder="e.g. Ramesh Kumar"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm normal-case"
          />
        </label>
        <label className="text-xs font-medium text-slate-700">
          Worker mobile number (international format)
          <input
            type="tel"
            value={values.driver_phone || ""}
            onChange={(event) => update("driver_phone", event.target.value)}
            placeholder="+919876543210"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </label>
        <div className="sm:col-span-2">
          <p className="text-xs font-medium text-slate-700">
            Deliver within (hours)
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {DELIVERY_HOUR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => update("delivery_within_hours", preset)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  selectedHours === preset
                    ? "border-indigo-700 bg-indigo-700 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:border-indigo-400"
                }`}
              >
                {preset}h
              </button>
            ))}
            <input
              type="number"
              min="1"
              max="168"
              aria-label="Custom delivery hours"
              value={values.delivery_within_hours ?? 4}
              onChange={(event) =>
                update("delivery_within_hours", event.target.value)
              }
              className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
            />
          </div>
        </div>
        <label className="text-xs font-medium text-slate-700">
          PHC coordination number (optional)
          <input
            type="tel"
            value={values.contact_phone || ""}
            onChange={(event) => update("contact_phone", event.target.value)}
            placeholder="+919811112222"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="text-xs font-medium text-slate-700">
          Pickup instructions (optional)
          <input
            value={values.instructions || ""}
            onChange={(event) => update("instructions", event.target.value)}
            maxLength={1000}
            placeholder="Gate contact, cold chain, etc."
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm normal-case"
          />
        </label>
      </div>

      <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Message preview
        </p>
        <pre className="mt-1.5 whitespace-pre-wrap break-words font-sans text-xs leading-5 text-slate-700">
          {dispatchMessage}
        </pre>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={onSubmit}
          className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
        >
          {retry ? "Retry Assignment" : "Save Assignment"}
        </button>
        {whatsAppHref ? (
          <a
            href={whatsAppHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onChannelSent?.("WhatsApp")}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Open in WhatsApp ↗
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="cursor-not-allowed rounded-lg bg-emerald-700/40 px-4 py-2 text-sm font-semibold text-white"
          >
            Open in WhatsApp ↗
          </span>
        )}
        {smsHref ? (
          <a
            href={smsHref}
            onClick={() => onChannelSent?.("SMS")}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Open in SMS
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="cursor-not-allowed rounded-lg border border-slate-200 bg-white/60 px-3.5 py-2 text-sm font-semibold text-slate-400"
          >
            Open in SMS
          </span>
        )}
        <button
          type="button"
          onClick={copyMessage}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          {copied ? "Copied" : "Copy Message"}
        </button>
      </div>

      <p className="mt-2.5 text-[11px] leading-4 text-slate-600">
        <strong>WhatsApp</strong> and <strong>SMS</strong> open directly on your
        device so messages never send from someone else&apos;s number. Saving also
        queues the n8n workflow (safe allowlist mode enforced when{" "}
        <code className="font-mono">ALLOWED_NOTIFY_PHONES</code> is set).
      </p>
    </div>
  );
}

function TransferDetail({
  details,
  currentPhcId,
  comment,
  setComment,
  onClose,
  onSubmitComment,
  onApprove,
  onOfferPartial,
  onAcceptOffer,
  onDeclineOffer,
  onUnableToFulfill,
  onCancel,
  onUpdateDelivery,
  onRefresh,
  busy,
}) {
  const { transfer, events, delivery } = details;
  const [deliveryIssue, setDeliveryIssue] = useState("");
  const [modalPartialQty, setModalPartialQty] = useState("");
  const [modalPartialMsg, setModalPartialMsg] = useState("");
  const [modalUnableReason, setModalUnableReason] = useState("");
  const [modalOfferReply, setModalOfferReply] = useState("");
  const isDonor = currentPhcId === transfer.source_phc;
  const isRequester = currentPhcId === transfer.destination_phc;
  const isBusy = busy.endsWith(`-${transfer.transfer_id}`);
  const canReportIssue =
    (isDonor || isRequester) &&
    delivery &&
    ["dispatch_requested", "picked_up"].includes(delivery.status);
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-slate-950/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-detail-title"
        className="mx-auto my-6 max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
              Transfer Brief · #{transfer.transfer_id}
            </p>
            <h2 id="transfer-detail-title" className="mt-1 text-xl font-bold">
              {transfer.medicine_name} · {transfer.quantity} {transfer.unit}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              From <strong>{transfer.source_phc_name}</strong> ({transfer.source_district}, {transfer.source_state})
              {" → "}
              To <strong>{transfer.destination_phc_name}</strong> ({transfer.destination_district}, {transfer.destination_state})
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-slate-100">
            Close
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Status</p>
            <div className="mt-1"><StatusPill status={transfer.status} /></div>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Requested</p>
            <p className="mt-1 font-semibold text-slate-900">
              {transfer.requested_quantity || transfer.quantity} {transfer.unit}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">
              {transfer.status === "approved" ? "Approved" : "Offered"}
            </p>
            <p className="mt-1 font-semibold text-slate-900">
              {transfer.status === "approved"
                ? `${transfer.quantity} ${transfer.unit}`
                : transfer.offered_quantity != null
                  ? `${transfer.offered_quantity} ${transfer.unit}`
                  : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Distance</p>
            <p className="mt-1 font-semibold text-slate-900">
              {transfer.distance_km != null ? `${transfer.distance_km} km` : "—"}
            </p>
          </div>
          {transfer.batch_no && (
            <div className="col-span-2 sm:col-span-4">
              <p className="text-xs text-slate-500">
                Batch <strong>{transfer.batch_no}</strong>
                {transfer.expiry_date ? ` · Expires ${transfer.expiry_date}` : ""}
              </p>
            </div>
          )}
          {transfer.proposal_reason && (
            <div className="col-span-2 sm:col-span-4">
              <p className="text-xs uppercase tracking-wide text-slate-400">Request brief</p>
              <p className="mt-0.5 text-sm text-slate-700">{transfer.proposal_reason}</p>
            </div>
          )}
          {transfer.offer_message && (
            <div className="col-span-2 rounded-lg bg-amber-50 p-2.5 sm:col-span-4">
              <p className="text-xs font-semibold text-amber-800">Donor partial-offer note</p>
              <p className="mt-0.5 text-sm text-amber-950">{transfer.offer_message}</p>
            </div>
          )}
          {transfer.unable_reason && (
            <div className="col-span-2 rounded-lg bg-rose-50 p-2.5 sm:col-span-4">
              <p className="text-xs font-semibold text-rose-800">Unable to fulfill reason</p>
              <p className="mt-0.5 text-sm text-rose-950">{transfer.unable_reason}</p>
            </div>
          )}
        </div>

        {isDonor && transfer.status === "proposed" && (
          <div className="mt-4 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
            <p className="text-sm font-semibold text-slate-900">Respond to this request</p>
            <DonorSafetyNotice
              transfer={transfer}
              onFillPartial={(qty, msg) => {
                setModalPartialQty(String(qty));
                setModalPartialMsg(msg);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={
                  isBusy ||
                  (transfer.max_approvable_quantity != null &&
                    Number(transfer.requested_quantity || transfer.quantity) >
                      Number(transfer.max_approvable_quantity))
                }
                onClick={onApprove}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Approve {transfer.requested_quantity || transfer.quantity} {transfer.unit}
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[120px_1fr_auto]">
              <input
                type="number"
                min="1"
                max={
                  transfer.max_approvable_quantity != null
                    ? Math.min(
                        Number(transfer.max_approvable_quantity),
                        Math.max(
                          Number(transfer.requested_quantity || transfer.quantity) - 1,
                          1
                        )
                      )
                    : Math.max(
                        Number(transfer.requested_quantity || transfer.quantity) - 1,
                        1
                      )
                }
                value={modalPartialQty}
                onChange={(event) => setModalPartialQty(event.target.value)}
                placeholder="Partial qty"
                aria-label="Partial quantity to offer"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                value={modalPartialMsg}
                onChange={(event) => setModalPartialMsg(event.target.value)}
                maxLength={1000}
                placeholder="e.g. I have 25 extra units, will you need them?"
                aria-label="Partial offer message"
                className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={
                  isBusy ||
                  !modalPartialQty ||
                  (transfer.max_approvable_quantity != null &&
                    Number(transfer.max_approvable_quantity) <= 0)
                }
                onClick={async () => {
                  await onOfferPartial(modalPartialQty, modalPartialMsg.trim());
                  setModalPartialQty("");
                  setModalPartialMsg("");
                }}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-50"
              >
                Offer partial
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={modalUnableReason}
                onChange={(event) => setModalUnableReason(event.target.value)}
                maxLength={1000}
                placeholder="Reason you cannot fulfill"
                aria-label="Unable to fulfill reason"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={isBusy || !modalUnableReason.trim()}
                onClick={async () => {
                  await onUnableToFulfill(modalUnableReason.trim());
                  setModalUnableReason("");
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
              >
                Unable to fulfill
              </button>
            </div>
          </div>
        )}

        {isDonor && transfer.status === "requester_accepted" && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-medium text-emerald-900">
              {transfer.destination_phc_name} accepted your partial offer of{" "}
              {transfer.offered_quantity} {transfer.unit}. Confirm to apply the transfer.
            </p>
            <button
              type="button"
              disabled={isBusy}
              onClick={onApprove}
              className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Confirm {transfer.offered_quantity} {transfer.unit}
            </button>
          </div>
        )}

        {isRequester && transfer.status === "partial_offered" && (
          <div className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-950">
              {transfer.source_phc_name} offered {transfer.offered_quantity}{" "}
              of {transfer.requested_quantity} {transfer.unit}.
            </p>
            <input
              value={modalOfferReply}
              onChange={(event) => setModalOfferReply(event.target.value)}
              maxLength={1000}
              placeholder="Optional reply (e.g. Yes, please send 25 units)"
              className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAcceptOffer(modalOfferReply.trim())}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Accept {transfer.offered_quantity} {transfer.unit}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDeclineOffer(modalOfferReply.trim())}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
              >
                Decline offer
              </button>
            </div>
          </div>
        )}

        {isRequester && transfer.status === "proposed" && (
          <div className="mt-4">
            <button
              type="button"
              disabled={isBusy}
              onClick={onCancel}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
            >
              Cancel request
            </button>
          </div>
        )}

        <div className="mt-5 max-h-80 space-y-3 overflow-y-auto">
          {events.map((event) => (
            <div key={event.event_id} className="rounded-xl bg-slate-50 p-3">
              <div className="flex justify-between gap-3">
                <p className="text-sm font-semibold capitalize text-slate-800">
                  {event.event_type.replaceAll("_", " ")}
                  {event.actor_phc_name || event.actor_phc_id
                    ? ` · ${event.actor_phc_name || event.actor_phc_id}`
                    : ""}
                </p>
                <time className="shrink-0 text-xs text-slate-500">
                  {new Date(event.created_at).toLocaleString()}
                </time>
              </div>
              {event.quantity && (
                <p className="mt-1 text-sm text-slate-700">
                  Quantity: {event.quantity} {transfer.unit}
                </p>
              )}
              {event.message && (
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                  {event.message}
                </p>
              )}
            </div>
          ))}
        </div>

        {!["approved", "rejected", "cancelled", "offer_declined"].includes(
          transfer.status
        ) && (
          <div className="mt-4 flex gap-2">
            <input
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              maxLength={1000}
              placeholder="Add a comment (up to 1000 characters)"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={!comment.trim() || busy === `comment-${transfer.transfer_id}`}
              onClick={onSubmitComment}
              className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Comment
            </button>
          </div>
        )}

        {delivery && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-slate-900">
                Delivery Assigned ·{" "}
                <span className="capitalize">
                  {delivery.status.replaceAll("_", " ")}
                </span>
              </p>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold capitalize text-emerald-800 ring-1 ring-emerald-200">
                Notification: {delivery.notification_status}
              </span>
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              {delivery.driver_name && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Authorized Worker
                  </dt>
                  <dd className="font-semibold text-slate-900">
                    {delivery.driver_name}
                  </dd>
                </div>
              )}
              {delivery.delivery_within_hours && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Delivery Deadline
                  </dt>
                  <dd className="font-semibold text-slate-900">
                    Within {delivery.delivery_within_hours} hour
                    {delivery.delivery_within_hours === 1 ? "" : "s"}
                  </dd>
                </div>
              )}
              {delivery.driver_phone && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Worker Mobile
                  </dt>
                  <dd className="font-mono text-xs text-slate-800">
                    {delivery.driver_phone}
                  </dd>
                </div>
              )}
              {delivery.pickup_window_start && delivery.pickup_window_end && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">
                    Delivery Window
                  </dt>
                  <dd className="text-xs text-slate-800">
                    {new Date(delivery.pickup_window_start).toLocaleString()} –{" "}
                    {new Date(delivery.pickup_window_end).toLocaleString()}
                  </dd>
                </div>
              )}
              {delivery.instructions && (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium text-slate-500">
                    Pickup Instructions
                  </dt>
                  <dd className="whitespace-pre-wrap text-slate-800">
                    {delivery.instructions}
                  </dd>
                </div>
              )}
            </dl>
            {delivery.last_error && (
              <p className="mt-2 text-xs font-medium text-rose-700">
                {delivery.last_error}
              </p>
            )}
            {delivery.status === "dispatch_requested" && isDonor && (
              <button
                type="button"
                onClick={() => onUpdateDelivery("picked_up")}
                className="mt-3 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white"
              >
                Mark picked up
              </button>
            )}
            {delivery.status === "picked_up" && isRequester && (
              <button
                type="button"
                onClick={() => onUpdateDelivery("delivered")}
                className="mt-3 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
              >
                Confirm delivered
              </button>
            )}
            {canReportIssue && (
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  value={deliveryIssue}
                  onChange={(event) => setDeliveryIssue(event.target.value)}
                  placeholder="Delivery issue"
                  maxLength={1000}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={!deliveryIssue.trim()}
                  onClick={() => onUpdateDelivery("delivery_issue", deliveryIssue)}
                  className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50"
                >
                  Report issue
                </button>
              </div>
            )}
          </div>
        )}
        <button type="button" onClick={onRefresh} className="mt-4 text-sm font-semibold text-indigo-700">
          Refresh history
        </button>
      </section>
    </div>
  );
}
