import crypto from "crypto";
import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { projectBatchWaste } from "../services/expiry.js";
import { findEarliestFeasibleBatch } from "../services/expiryRedistribution.js";
import {
  buildDispatchMessage,
  buildTransferNotification,
  canPerformTransferAction,
  getTransferParticipant,
  isPhoneAllowlisted,
  TRANSFER_ACTIONS,
  validateDeliveryWithinHours,
  validateE164Phone,
  validatePositiveInteger,
} from "../services/transferWorkflow.js";

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function distanceBetweenPhcs(source, destination) {
  if (
    source.latitude == null ||
    source.longitude == null ||
    destination.latitude == null ||
    destination.longitude == null
  ) {
    return null;
  }

  const [lat1, lon1, lat2, lon2] = [
    source.latitude,
    source.longitude,
    destination.latitude,
    destination.longitude,
  ].map(Number);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;

  const radians = (value) => (value * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) *
      Math.cos(radians(lat2)) *
      Math.sin(dLon / 2) ** 2;
  return Number(
    (6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1)
  );
}

function donorFloor(row) {
  return Math.ceil(
    Math.max(
      2 * Number(row.lead_time_days) * Number(row.avg_daily_consumption),
      Number(row.minimum_stock)
    )
  );
}

function destinationNeed(row) {
  const target = Math.ceil(
    3 * Number(row.lead_time_days) * Number(row.avg_daily_consumption)
  );
  return Math.max(target - Number(row.current_stock), 0);
}

async function getDonationPlan(donorPhc, recipientPhc, medicineId) {
  const [inventory, asOfResult, batchResult] = await Promise.all([
    loadInventoryWithRisk({ medicineId, includeForecast: true }),
    pool.query("SELECT MAX(date)::text AS as_of_date FROM consumption"),
    pool.query(
      `
      SELECT phc_id, medicine_id, batch_no, quantity,
             expiry_date::text AS expiry_date
      FROM inventory_batch
      WHERE phc_id = $1 AND medicine_id = $2 AND quantity > 0
      ORDER BY expiry_date, batch_no
      `,
      [donorPhc, medicineId]
    ),
  ]);
  const donor = inventory.find((row) => row.phc_id === donorPhc);
  const recipient = inventory.find((row) => row.phc_id === recipientPhc);
  const asOfDate = asOfResult.rows[0]?.as_of_date;
  if (!donor || !recipient || !asOfDate) return null;

  const batches = projectBatchWaste(
    batchResult.rows,
    Number(donor.avg_daily_consumption),
    asOfDate
  );
  const plan = findEarliestFeasibleBatch({
    batches,
    donorSurplus: Math.max(
      Number(donor.current_stock) - donorFloor(donor),
      0
    ),
    destinationNeed: destinationNeed(recipient),
    receiverDailyDemand: Number(recipient.avg_daily_consumption),
  });

  return {
    donor,
    recipient,
    distanceKm: distanceBetweenPhcs(donor, recipient),
    plan,
  };
}

async function insertEvent(
  client,
  { transferId, user, eventType, message = null, quantity = null }
) {
  await client.query(
    `
    INSERT INTO transfer_event (
      transfer_id, actor_user_id, actor_phc_id, event_type, message, quantity
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    `,
    [
      transferId,
      user?.user_id ?? null,
      user?.phc_id ?? null,
      eventType,
      message,
      quantity,
    ]
  );
}

async function getTransfer(id, client = pool, forUpdate = true) {
  const lockClause = forUpdate ? " FOR UPDATE" : "";
  const result = await client.query(
    `SELECT * FROM transfer WHERE transfer_id = $1${lockClause}`,
    [id]
  );
  return result.rows[0] || null;
}

async function eventResponse(error, res, fallback) {
  if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
  console.error(fallback, error);
  return res.status(500).json({ error: fallback });
}

export async function listTransferNotifications(req, res) {
  try {
    const phcId = req.user?.phc_id;
    if (req.user?.role !== "PHC" || !phcId) {
      return res.status(403).json({ error: "A PHC account is required" });
    }

    const result = await pool.query(
      `
      SELECT t.transfer_id, t.source_phc, donor.name AS source_phc_name,
             t.destination_phc, recipient.name AS destination_phc_name,
             t.medicine_id, m.name AS medicine_name, m.unit,
             t.quantity, t.requested_quantity, t.offered_quantity,
             t.offer_message, t.unable_reason, t.status,
             t.distance_km, t.proposal_reason,
             t.created_at, t.updated_at,
             d.status AS delivery_status,
             d.notification_status,
             le.event_type AS latest_event_type,
             le.message AS latest_event_message,
             le.created_at AS latest_event_at
      FROM transfer t
      JOIN phc donor ON donor.phc_id = t.source_phc
      JOIN phc recipient ON recipient.phc_id = t.destination_phc
      JOIN medicine m ON m.medicine_id = t.medicine_id
      LEFT JOIN transfer_delivery d ON d.transfer_id = t.transfer_id
      LEFT JOIN LATERAL (
        SELECT e.event_type, e.message, e.created_at
        FROM transfer_event e
        WHERE e.transfer_id = t.transfer_id
        ORDER BY e.created_at DESC, e.event_id DESC
        LIMIT 1
      ) le ON TRUE
      WHERE t.source_phc = $1 OR t.destination_phc = $1
      ORDER BY t.updated_at DESC, t.transfer_id DESC
      LIMIT 60
      `,
      [phcId]
    );

    const notifications = result.rows
      .map((row) => {
        const meta = buildTransferNotification(row, phcId);
        if (!meta) return null;
        return {
          transfer_id: row.transfer_id,
          source_phc: row.source_phc,
          source_phc_name: row.source_phc_name,
          destination_phc: row.destination_phc,
          destination_phc_name: row.destination_phc_name,
          medicine_id: row.medicine_id,
          medicine_name: row.medicine_name,
          unit: row.unit,
          quantity: Number(row.quantity),
          requested_quantity: Number(row.requested_quantity || row.quantity),
          offered_quantity:
            row.offered_quantity != null ? Number(row.offered_quantity) : null,
          distance_km: row.distance_km != null ? Number(row.distance_km) : null,
          status: row.status,
          delivery_status: row.delivery_status,
          notification_status: row.notification_status,
          latest_event_type: row.latest_event_type,
          latest_event_message: row.latest_event_message,
          latest_event_at: row.latest_event_at || row.updated_at,
          updated_at: row.updated_at,
          ...meta,
        };
      })
      .filter(Boolean);

    const actionCount = notifications.filter((item) => item.requires_action).length;
    res.json({
      action_count: actionCount,
      count: Math.min(notifications.length, 30),
      notifications: notifications.slice(0, 30),
    });
  } catch (error) {
    console.error("Transfer notifications error:", error);
    res.status(500).json({ error: "Failed to load transfer notifications" });
  }
}

async function attachDonorAvailability(rows) {
  const openRows = rows.filter((row) =>
    ["proposed", "partial_offered", "requester_accepted"].includes(row.status)
  );
  if (openRows.length === 0) return rows;

  const medicineIds = [...new Set(openRows.map((row) => row.medicine_id))];
  const phcIds = [
    ...new Set(openRows.flatMap((row) => [row.source_phc, row.destination_phc])),
  ];
  const donorPhcIds = [...new Set(openRows.map((row) => row.source_phc))];

  const [inventory, asOfResult, batchResult] = await Promise.all([
    loadInventoryWithRisk({ includeForecast: true }),
    pool.query("SELECT MAX(date)::text AS as_of_date FROM consumption"),
    pool.query(
      `
      SELECT phc_id, medicine_id, batch_no, quantity,
             expiry_date::text AS expiry_date
      FROM inventory_batch
      WHERE phc_id = ANY($1::varchar[])
        AND medicine_id = ANY($2::varchar[])
        AND quantity > 0
      ORDER BY phc_id, medicine_id, expiry_date, batch_no
      `,
      [donorPhcIds, medicineIds]
    ),
  ]);

  const asOfDate = asOfResult.rows[0]?.as_of_date;
  const invMap = new Map(
    inventory
      .filter(
        (row) => phcIds.includes(row.phc_id) && medicineIds.includes(row.medicine_id)
      )
      .map((row) => [`${row.phc_id}|${row.medicine_id}`, row])
  );
  const batchGroups = new Map();
  for (const batch of batchResult.rows) {
    const key = `${batch.phc_id}|${batch.medicine_id}`;
    if (!batchGroups.has(key)) batchGroups.set(key, []);
    batchGroups.get(key).push(batch);
  }

  return rows.map((row) => {
    if (!["proposed", "partial_offered", "requester_accepted"].includes(row.status)) {
      return row;
    }
    const donor = invMap.get(`${row.source_phc}|${row.medicine_id}`);
    const recipient = invMap.get(`${row.destination_phc}|${row.medicine_id}`);
    if (!donor || !recipient || !asOfDate) return row;

    const floor = donorFloor(donor);
    const stock = Number(donor.current_stock);
    const surplus = Math.max(stock - floor, 0);
    const need = destinationNeed(recipient);
    const projected = projectBatchWaste(
      batchGroups.get(`${row.source_phc}|${row.medicine_id}`) || [],
      Number(donor.avg_daily_consumption),
      asOfDate
    );
    const feasible = findEarliestFeasibleBatch({
      batches: projected,
      donorSurplus: surplus,
      destinationNeed: need,
      receiverDailyDemand: Number(recipient.avg_daily_consumption),
    });

    return {
      ...row,
      donor_current_stock: stock,
      donor_floor: floor,
      donor_safe_surplus: surplus,
      recipient_need: need,
      max_approvable_quantity: feasible ? feasible.plan.quantity : 0,
      earliest_batch_no: feasible ? feasible.batch.batch_no : null,
      earliest_batch_expiry: feasible ? feasible.batch.expiry_date : null,
    };
  });
}

export async function listTransferInbox(req, res) {
  try {
    const phcId = req.user?.phc_id;
    if (req.user?.role !== "PHC" || !phcId) {
      return res.status(403).json({ error: "A PHC account is required" });
    }

    const result = await pool.query(
      `
      SELECT t.transfer_id, t.source_phc, donor.name AS source_phc_name,
             t.destination_phc, recipient.name AS destination_phc_name,
             t.medicine_id, m.name AS medicine_name, m.unit,
             t.batch_no, b.expiry_date::text AS expiry_date,
             t.quantity, t.requested_quantity,
             t.offered_quantity, t.offer_message, t.status,
             t.distance_km, t.proposal_reason, t.created_at, t.updated_at,
             donor.district AS source_district,
             donor.state AS source_state,
             donor.latitude AS source_latitude,
             donor.longitude AS source_longitude,
             recipient.district AS destination_district,
             recipient.state AS destination_state,
             recipient.latitude AS destination_latitude,
             recipient.longitude AS destination_longitude,
             d.status AS delivery_status,
             d.notification_status,
             d.driver_name,
             d.delivery_within_hours,
             le.event_type AS latest_event_type,
             le.message AS latest_event_message,
             le.created_at AS latest_event_at
      FROM transfer t
      JOIN phc donor ON donor.phc_id = t.source_phc
      JOIN phc recipient ON recipient.phc_id = t.destination_phc
      JOIN medicine m ON m.medicine_id = t.medicine_id
      LEFT JOIN inventory_batch b
        ON b.phc_id = t.source_phc
        AND b.medicine_id = t.medicine_id
        AND b.batch_no = t.batch_no
      LEFT JOIN transfer_delivery d ON d.transfer_id = t.transfer_id
      LEFT JOIN LATERAL (
        SELECT e.event_type, e.message, e.created_at
        FROM transfer_event e
        WHERE e.transfer_id = t.transfer_id
        ORDER BY e.created_at DESC, e.event_id DESC
        LIMIT 1
      ) le ON TRUE
      WHERE t.source_phc = $1
        AND (
          t.status IN ('proposed', 'partial_offered', 'requester_accepted')
          OR t.status = 'approved'
        )
      ORDER BY t.updated_at DESC, t.transfer_id DESC
      LIMIT 200
      `,
      [phcId]
    );
    const enriched = await attachDonorAvailability(result.rows);
    res.json({ count: enriched.length, transfers: enriched });
  } catch (error) {
    console.error("Transfer inbox error:", error);
    res.status(500).json({ error: "Failed to load incoming transfer requests" });
  }
}

export async function listTransferOutbox(req, res) {
  try {
    const phcId = req.user?.phc_id;
    if (req.user?.role !== "PHC" || !phcId) {
      return res.status(403).json({ error: "A PHC account is required" });
    }

    const result = await pool.query(
      `
      SELECT t.transfer_id, t.source_phc, donor.name AS source_phc_name,
             t.destination_phc, recipient.name AS destination_phc_name,
             t.medicine_id, m.name AS medicine_name, m.unit,
             t.batch_no, b.expiry_date::text AS expiry_date,
             t.quantity, t.requested_quantity,
             t.offered_quantity, t.offer_message, t.status,
             t.distance_km, t.proposal_reason, t.created_at, t.updated_at,
             t.unable_reason, d.status AS delivery_status,
             d.notification_status,
             le.event_type AS latest_event_type,
             le.message AS latest_event_message,
             le.created_at AS latest_event_at
      FROM transfer t
      JOIN phc donor ON donor.phc_id = t.source_phc
      JOIN phc recipient ON recipient.phc_id = t.destination_phc
      JOIN medicine m ON m.medicine_id = t.medicine_id
      LEFT JOIN inventory_batch b
        ON b.phc_id = t.source_phc
        AND b.medicine_id = t.medicine_id
        AND b.batch_no = t.batch_no
      LEFT JOIN transfer_delivery d ON d.transfer_id = t.transfer_id
      LEFT JOIN LATERAL (
        SELECT e.event_type, e.message, e.created_at
        FROM transfer_event e
        WHERE e.transfer_id = t.transfer_id
        ORDER BY e.created_at DESC, e.event_id DESC
        LIMIT 1
      ) le ON TRUE
      WHERE t.destination_phc = $1
      ORDER BY t.updated_at DESC, t.transfer_id DESC
      LIMIT 200
      `,
      [phcId]
    );
    res.json({ count: result.rows.length, transfers: result.rows });
  } catch (error) {
    console.error("Transfer outbox error:", error);
    res.status(500).json({ error: "Failed to load outgoing transfer requests" });
  }
}

export async function getTransferDetail(req, res) {
  try {
    const transferId = Number(req.params.transferId);
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      return res.status(400).json({ error: "Invalid transfer ID" });
    }
    const transfer = await getTransfer(transferId, pool, false);
    if (!transfer) return res.status(404).json({ error: "Transfer not found" });
    if (!getTransferParticipant(req.user, transfer)) {
      return res.status(403).json({ error: "You cannot view this transfer" });
    }

    const [details, events, delivery] = await Promise.all([
      pool.query(
        `
        SELECT t.*, donor.name AS source_phc_name,
               donor.district AS source_district, donor.state AS source_state,
               donor.latitude AS source_latitude, donor.longitude AS source_longitude,
               recipient.name AS destination_phc_name,
               recipient.district AS destination_district,
               recipient.state AS destination_state,
               recipient.latitude AS destination_latitude,
               recipient.longitude AS destination_longitude,
               m.name AS medicine_name, m.unit,
               b.expiry_date::text AS expiry_date
        FROM transfer t
        JOIN phc donor ON donor.phc_id = t.source_phc
        JOIN phc recipient ON recipient.phc_id = t.destination_phc
        JOIN medicine m ON m.medicine_id = t.medicine_id
        LEFT JOIN inventory_batch b
          ON b.phc_id = t.source_phc
          AND b.medicine_id = t.medicine_id
          AND b.batch_no = t.batch_no
        WHERE t.transfer_id = $1
        `,
        [transferId]
      ),
      pool.query(
        `
        SELECT e.event_id, e.actor_phc_id, p.name AS actor_phc_name,
               e.event_type, e.message, e.quantity, e.created_at
        FROM transfer_event e
        LEFT JOIN phc p ON p.phc_id = e.actor_phc_id
        WHERE e.transfer_id = $1
        ORDER BY e.created_at, e.event_id
        `,
        [transferId]
      ),
      pool.query(
        `
        SELECT status, notification_status, driver_name,
               delivery_within_hours, pickup_window_start,
               pickup_window_end, instructions, provider_message_id,
               last_error,
               CASE WHEN $2 THEN driver_phone ELSE NULL END AS driver_phone
        FROM transfer_delivery
        WHERE transfer_id = $1
        `,
        [transferId, req.user.phc_id === transfer.source_phc]
      ),
    ]);

    const [transferRow] =
      req.user.phc_id === transfer.source_phc
        ? await attachDonorAvailability(details.rows)
        : details.rows;

    res.json({
      transfer: transferRow,
      events: events.rows,
      delivery: delivery.rows[0] || null,
    });
  } catch (error) {
    console.error("Transfer detail error:", error);
    res.status(500).json({ error: "Failed to load transfer details" });
  }
}

export async function createTransferRequest(req, res) {
  let client;
  try {
    const requesterPhc = req.user?.phc_id;
    if (req.user?.role !== "PHC" || !requesterPhc) {
      throw httpError(403, "Only a PHC account can create a transfer request");
    }
    const donorPhc = String(req.body?.donor_phc || "");
    const medicineId = String(req.body?.medicine_id || "");
    const quantity = validatePositiveInteger(req.body?.quantity);
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : null;
    const surplusOfferId = req.body?.surplus_offer_id
      ? Number(req.body.surplus_offer_id)
      : null;
    let surplusBatchNo = null;

    if (!donorPhc || !medicineId || !quantity) {
      throw httpError(400, "donor_phc, medicine_id, and a positive integer quantity are required");
    }
    if (donorPhc === requesterPhc) {
      throw httpError(400, "A PHC cannot request stock from itself");
    }
    if (message && message.length > 1000) {
      throw httpError(400, "Request message must be 1000 characters or fewer");
    }
    if (
      surplusOfferId != null &&
      (!Number.isSafeInteger(surplusOfferId) || surplusOfferId <= 0)
    ) {
      throw httpError(400, "Invalid surplus offer ID");
    }

    if (surplusOfferId != null) {
      const offerResult = await pool.query(
        `
        SELECT phc_id, medicine_id, batch_no, remaining_quantity
        FROM phc_surplus_offer
        WHERE offer_id = $1 AND status = 'active'
        `,
        [surplusOfferId]
      );
      const offer = offerResult.rows[0];
      if (
        !offer ||
        offer.phc_id !== donorPhc ||
        offer.medicine_id !== medicineId ||
        Number(offer.remaining_quantity) < quantity
      ) {
        throw httpError(409, "The selected surplus listing is no longer available");
      }
      surplusBatchNo = offer.batch_no;
    }

    const plan = await getDonationPlan(donorPhc, requesterPhc, medicineId);
    if (!plan) throw httpError(404, "Donor or requester inventory was not found");
    if (plan.distanceKm == null) {
      throw httpError(409, "PHC coordinates are unavailable");
    }
    if (plan.distanceKm > 250) {
      throw httpError(409, "Transfers are limited to PHCs within 250 km");
    }
    if (destinationNeed(plan.recipient) <= 0) {
      throw httpError(409, "The requester has no calculated shortage for this medicine");
    }
    if (quantity > destinationNeed(plan.recipient)) {
      throw httpError(409, "Requested quantity exceeds the recipient's calculated need");
    }
    if (!plan.plan) {
      throw httpError(409, "The selected donor has no eligible stock for this medicine");
    }
    if (
      surplusBatchNo &&
      plan.plan.batch.batch_no !== surplusBatchNo
    ) {
      throw httpError(409, "The listed surplus batch is no longer the earliest eligible batch");
    }

    client = await pool.connect();
    await client.query("BEGIN");
    if (surplusOfferId != null) {
      const lockedOffer = await client.query(
        `
        SELECT offer_id, remaining_quantity
        FROM phc_surplus_offer
        WHERE offer_id = $1 AND phc_id = $2 AND medicine_id = $3
          AND status = 'active' AND remaining_quantity >= $4
        FOR UPDATE
        `,
        [surplusOfferId, donorPhc, medicineId, quantity]
      );
      if (lockedOffer.rows.length === 0) {
        throw httpError(409, "The selected surplus listing is no longer available");
      }
    }

    const inserted = await client.query(
      `
      INSERT INTO transfer (
        source_phc, destination_phc, medicine_id, batch_no,
        quantity, requested_quantity, projected_waste_avoided,
        distance_km, status, proposal_reason, explanation,
        surplus_offer_id, updated_at
      )
      VALUES ($1, $2, $3, $8, $4, $4, 0, $5, 'proposed', $6, NULL, $7, NOW())
      RETURNING *
      `,
      [
        donorPhc,
        requesterPhc,
        medicineId,
        quantity,
        plan.distanceKm,
        message || null,
        surplusOfferId,
        surplusBatchNo,
      ]
    );
    await insertEvent(client, {
      transferId: inserted.rows[0].transfer_id,
      user: req.user,
      eventType: "request_created",
      message,
      quantity,
    });
    await client.query("COMMIT");
    res.status(201).json({
      message: "Transfer request sent to the donor PHC",
      transfer: inserted.rows[0],
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to create transfer request");
  } finally {
    client?.release();
  }
}

export async function createSurplusOffer(req, res) {
  let client;
  try {
    const phcId = req.user?.phc_id;
    if (req.user?.role !== "PHC" || !phcId) {
      throw httpError(403, "Only a PHC account can list surplus stock");
    }
    const medicineId = String(req.body?.medicine_id || "");
    const batchNo = String(req.body?.batch_no || "");
    const quantity = validatePositiveInteger(req.body?.quantity);
    if (!medicineId || !batchNo || !quantity) {
      throw httpError(400, "medicine_id, batch_no, and a positive integer quantity are required");
    }

    const plan = await getDonationPlan(phcId, phcId, medicineId);
    if (!plan) throw httpError(404, "PHC inventory was not found");
    const batchResult = await pool.query(
      `
      SELECT batch_no, quantity
      FROM inventory_batch
      WHERE phc_id = $1 AND medicine_id = $2 AND batch_no = $3
        AND quantity > 0
      `,
      [phcId, medicineId, batchNo]
    );
    const batch = batchResult.rows[0];
    const safeSurplus = Math.max(
      Number(plan.donor.current_stock) - donorFloor(plan.donor),
      0
    );
    if (!batch || quantity > Math.min(Number(batch.quantity), safeSurplus)) {
      throw httpError(409, "Listed quantity exceeds available safe surplus in that batch");
    }

    client = await pool.connect();
    await client.query("BEGIN");
    const created = await client.query(
      `
      INSERT INTO phc_surplus_offer (
        phc_id, medicine_id, batch_no, quantity, remaining_quantity, created_by
      )
      VALUES ($1, $2, $3, $4, $4, $5)
      RETURNING *
      `,
      [phcId, medicineId, batchNo, quantity, req.user.user_id]
    );
    await client.query("COMMIT");
    res.status(201).json({ offer: created.rows[0] });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to list surplus stock");
  } finally {
    client?.release();
  }
}

export async function listSurplusOffers(req, res) {
  try {
    const medicineId = req.query.medicine_id || null;
    const result = await pool.query(
      `
      WITH asof AS (SELECT MAX(date) AS latest_date FROM consumption)
      SELECT o.offer_id, o.phc_id, p.name AS phc_name,
             p.district, p.state, p.latitude, p.longitude,
             o.medicine_id, m.name AS medicine_name, m.unit,
             o.batch_no, b.expiry_date::text AS expiry_date,
             o.remaining_quantity, o.created_at, o.updated_at
      FROM phc_surplus_offer o
      JOIN phc p ON p.phc_id = o.phc_id AND p.is_active = TRUE
      JOIN medicine m ON m.medicine_id = o.medicine_id
      JOIN inventory_batch b
        ON b.phc_id = o.phc_id
        AND b.medicine_id = o.medicine_id
        AND b.batch_no = o.batch_no
      CROSS JOIN asof
      WHERE o.status = 'active'
        AND o.remaining_quantity > 0
        AND b.expiry_date > asof.latest_date
        AND ($1::varchar IS NULL OR o.medicine_id = $1)
      ORDER BY o.updated_at DESC
      LIMIT 200
      `,
      [medicineId]
    );
    let offers = result.rows;
    if (req.user?.phc_id) {
      const ownPhc = await pool.query(
        "SELECT latitude, longitude FROM phc WHERE phc_id = $1",
        [req.user.phc_id]
      );
      if (ownPhc.rows[0]) {
        offers = offers
          .map((offer) => ({
            ...offer,
            distance_km: distanceBetweenPhcs(ownPhc.rows[0], offer),
          }))
          .sort(
            (a, b) =>
              (a.distance_km ?? Number.POSITIVE_INFINITY) -
                (b.distance_km ?? Number.POSITIVE_INFINITY) ||
              new Date(b.updated_at) - new Date(a.updated_at)
          );
      }
    }
    res.json({ count: offers.length, offers });
  } catch (error) {
    console.error("Surplus offer list error:", error);
    res.status(500).json({ error: "Failed to load available surplus" });
  }
}

export async function listMySurplusBatches(req, res) {
  try {
    if (req.user?.role !== "PHC" || !req.user?.phc_id) {
      return res.status(403).json({ error: "A PHC account is required" });
    }
    const inventory = await loadInventoryWithRisk({ includeForecast: true });
    const inventoryByMedicine = new Map(
      inventory
        .filter((row) => row.phc_id === req.user.phc_id)
        .map((row) => [row.medicine_id, row])
    );
    const batches = await pool.query(
      `
      WITH asof AS (SELECT MAX(date) AS latest_date FROM consumption)
      SELECT b.medicine_id, m.name AS medicine_name, m.unit,
             b.batch_no, b.quantity, b.expiry_date::text AS expiry_date,
             i.current_stock
      FROM inventory_batch b
      JOIN medicine m ON m.medicine_id = b.medicine_id
      JOIN inventory i
        ON i.phc_id = b.phc_id
        AND i.medicine_id = b.medicine_id
        AND i.date = (SELECT MAX(i2.date) FROM inventory i2
                      WHERE i2.phc_id = i.phc_id
                        AND i2.medicine_id = i.medicine_id)
      CROSS JOIN asof
      WHERE b.phc_id = $1
        AND b.quantity > 0
        AND b.expiry_date > asof.latest_date
      ORDER BY m.name, b.expiry_date, b.batch_no
      `,
      [req.user.phc_id]
    );
    const eligible = batches.rows.flatMap((batch) => {
      const row = inventoryByMedicine.get(batch.medicine_id);
      if (!row) return [];
      const surplus = Math.max(Number(row.current_stock) - donorFloor(row), 0);
      const quantity = Math.min(Number(batch.quantity), surplus);
      return quantity > 0 ? [{ ...batch, safe_surplus: quantity }] : [];
    });
    res.json({ count: eligible.length, batches: eligible });
  } catch (error) {
    console.error("PHC surplus batch list error:", error);
    res.status(500).json({ error: "Failed to load eligible surplus batches" });
  }
}

export async function withdrawSurplusOffer(req, res) {
  try {
    const offerId = Number(req.params.offerId);
    if (!Number.isSafeInteger(offerId) || offerId <= 0) {
      return res.status(400).json({ error: "Invalid surplus offer ID" });
    }
    const result = await pool.query(
      `
      UPDATE phc_surplus_offer
      SET status = 'withdrawn', updated_at = NOW()
      WHERE offer_id = $1 AND phc_id = $2 AND status = 'active'
      RETURNING offer_id
      `,
      [offerId, req.user?.phc_id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Active surplus offer not found" });
    }
    res.json({ message: "Surplus offer withdrawn" });
  } catch (error) {
    console.error("Surplus offer withdrawal error:", error);
    res.status(500).json({ error: "Failed to withdraw surplus offer" });
  }
}

export async function offerPartialTransfer(req, res) {
  let client;
  try {
    const transferId = Number(req.params.transferId);
    const offeredQuantity = validatePositiveInteger(req.body?.quantity);
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : null;
    if (!Number.isSafeInteger(transferId) || transferId <= 0 || !offeredQuantity) {
      throw httpError(400, "A valid transfer ID and positive offer quantity are required");
    }
    if (message && message.length > 1000) {
      throw httpError(400, "Offer message must be 1000 characters or fewer");
    }

    client = await pool.connect();
    await client.query("BEGIN");
    const transfer = await getTransfer(transferId, client);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (!canPerformTransferAction(req.user, transfer, TRANSFER_ACTIONS.OFFER_PARTIAL)) {
      throw httpError(403, "Only the donor PHC can offer a partial quantity");
    }
    if (offeredQuantity >= Number(transfer.requested_quantity)) {
      throw httpError(400, "Use full approval for the requested quantity");
    }
    const plan = await getDonationPlan(
      transfer.source_phc,
      transfer.destination_phc,
      transfer.medicine_id
    );
    if (!plan?.plan || offeredQuantity > plan.plan.plan.quantity) {
      const maxSafe = plan?.plan?.plan?.quantity ?? 0;
      throw httpError(
        409,
        maxSafe > 0
          ? `Offered quantity exceeds your safe transfer limit of ${maxSafe} units. Offer up to ${maxSafe} units or mark Unable to fulfill.`
          : "No safe surplus is available above your safety floor. Mark this request Unable to fulfill with a reason."
      );
    }

    await client.query(
      `
      UPDATE transfer
      SET status = 'partial_offered',
          offered_quantity = $2,
          offer_message = $3,
          updated_at = NOW()
      WHERE transfer_id = $1
      `,
      [transferId, offeredQuantity, message || null]
    );
    await insertEvent(client, {
      transferId,
      user: req.user,
      eventType: "partial_offer",
      message,
      quantity: offeredQuantity,
    });
    await client.query("COMMIT");
    res.json({ message: "Partial offer sent to the requester" });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to send partial offer");
  } finally {
    client?.release();
  }
}

export async function acceptPartialOffer(req, res) {
  await transitionOffer(req, res, "accept");
}

export async function declinePartialOffer(req, res) {
  await transitionOffer(req, res, "decline");
}

async function transitionOffer(req, res, action) {
  let client;
  try {
    const transferId = Number(req.params.transferId);
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : null;
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      throw httpError(400, "Invalid transfer ID");
    }
    if (message && message.length > 1000) {
      throw httpError(400, "Reply message must be 1000 characters or fewer");
    }
    client = await pool.connect();
    await client.query("BEGIN");
    const transfer = await getTransfer(transferId, client);
    if (!transfer) throw httpError(404, "Transfer not found");
    const actionType =
      action === "accept"
        ? TRANSFER_ACTIONS.ACCEPT_OFFER
        : TRANSFER_ACTIONS.DECLINE_OFFER;
    if (!canPerformTransferAction(req.user, transfer, actionType)) {
      throw httpError(403, "Only the requester PHC can respond to this partial offer");
    }
    const status = action === "accept" ? "requester_accepted" : "offer_declined";
    await client.query(
      "UPDATE transfer SET status = $2, updated_at = NOW() WHERE transfer_id = $1",
      [transferId, status]
    );
    await insertEvent(client, {
      transferId,
      user: req.user,
      eventType: action === "accept" ? "offer_accepted" : "offer_declined",
      message: message || null,
      quantity: Number(transfer.offered_quantity),
    });
    await client.query("COMMIT");
    res.json({
      message:
        action === "accept"
          ? "Partial offer accepted; awaiting donor confirmation"
          : "Partial offer declined",
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to update partial offer");
  } finally {
    client?.release();
  }
}

export async function markUnableToFulfill(req, res) {
  let client;
  try {
    const transferId = Number(req.params.transferId);
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      throw httpError(400, "Invalid transfer ID");
    }
    if (!reason || reason.length > 1000) {
      throw httpError(400, "A reason of 1–1000 characters is required");
    }
    client = await pool.connect();
    await client.query("BEGIN");
    const transfer = await getTransfer(transferId, client);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (
      !canPerformTransferAction(
        req.user,
        transfer,
        TRANSFER_ACTIONS.UNABLE_TO_FULFILL
      )
    ) {
      throw httpError(403, "Only the donor PHC can mark this request unable to fulfill");
    }
    await client.query(
      `
      UPDATE transfer
      SET status = 'rejected', unable_reason = $2, updated_at = NOW()
      WHERE transfer_id = $1
      `,
      [transferId, reason]
    );
    await insertEvent(client, {
      transferId,
      user: req.user,
      eventType: "unable_to_fulfill",
      message: reason,
    });
    await client.query("COMMIT");
    res.json({ message: "Request marked unable to fulfill" });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to update transfer request");
  } finally {
    client?.release();
  }
}

export async function cancelTransferRequest(req, res) {
  let client;
  try {
    const transferId = Number(req.params.transferId);
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      throw httpError(400, "Invalid transfer ID");
    }
    client = await pool.connect();
    await client.query("BEGIN");
    const transfer = await getTransfer(transferId, client);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (!canPerformTransferAction(req.user, transfer, TRANSFER_ACTIONS.CANCEL)) {
      throw httpError(403, "Only the requester can cancel an open request");
    }
    await client.query(
      "UPDATE transfer SET status = 'cancelled', updated_at = NOW() WHERE transfer_id = $1",
      [transferId]
    );
    await insertEvent(client, {
      transferId,
      user: req.user,
      eventType: "cancelled",
    });
    await client.query("COMMIT");
    res.json({ message: "Transfer request cancelled" });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to cancel transfer request");
  } finally {
    client?.release();
  }
}

export async function addTransferComment(req, res) {
  let client;
  try {
    const transferId = Number(req.params.transferId);
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      throw httpError(400, "Invalid transfer ID");
    }
    if (!message || message.length > 1000) {
      throw httpError(400, "Comment must contain 1–1000 characters");
    }
    client = await pool.connect();
    await client.query("BEGIN");
    const transfer = await getTransfer(transferId, client);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (!getTransferParticipant(req.user, transfer)) {
      throw httpError(403, "Only the participating PHCs can comment");
    }
    if (["approved", "rejected", "cancelled", "offer_declined"].includes(transfer.status)) {
      throw httpError(409, "This transfer thread is closed");
    }
    await insertEvent(client, {
      transferId,
      user: req.user,
      eventType: "comment",
      message,
    });
    await client.query(
      "UPDATE transfer SET updated_at = NOW() WHERE transfer_id = $1",
      [transferId]
    );
    await client.query("COMMIT");
    res.status(201).json({ message: "Comment added" });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to add transfer comment");
  } finally {
    client?.release();
  }
}

export async function assignTransferDelivery(req, res) {
  let client;
  try {
    const transferId = Number(req.params.transferId);
    const driverName =
      typeof req.body?.driver_name === "string"
        ? req.body.driver_name.trim()
        : null;
    const phone =
      typeof req.body?.driver_phone === "string"
        ? req.body.driver_phone.trim()
        : req.body?.driver_phone;
    const contactPhone =
      typeof req.body?.contact_phone === "string" && req.body.contact_phone.trim()
        ? req.body.contact_phone.trim()
        : null;
    const rawHours = req.body?.delivery_within_hours;
    const deliveryWithinHours =
      rawHours !== undefined && rawHours !== null && rawHours !== ""
        ? validateDeliveryWithinHours(rawHours)
        : null;
    const nowMs = Date.now();
    const start =
      req.body?.pickup_window_start
        ? new Date(req.body.pickup_window_start)
        : new Date(nowMs + 2 * 60 * 1000);
    const end =
      req.body?.pickup_window_end
        ? new Date(req.body.pickup_window_end)
        : deliveryWithinHours
          ? new Date(start.getTime() + deliveryWithinHours * 60 * 60 * 1000)
          : new Date(NaN);
    const instructions =
      typeof req.body?.instructions === "string"
        ? req.body.instructions.trim()
        : null;
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      throw httpError(400, "Invalid transfer ID");
    }
    if (driverName && driverName.length > 120) {
      throw httpError(400, "Authorized worker name must be 120 characters or fewer");
    }
    if (rawHours !== undefined && rawHours !== null && rawHours !== "" && !deliveryWithinHours) {
      throw httpError(400, "Delivery deadline must be an integer between 1 and 168 hours");
    }
    if (!validateE164Phone(phone)) {
      throw httpError(400, "Delivery worker's mobile number must use international E.164 format (e.g. +919876543210)");
    }
    if (contactPhone && !validateE164Phone(contactPhone)) {
      throw httpError(400, "PHC contact number must use international E.164 format");
    }
    if (
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      start <= new Date() ||
      end <= start
    ) {
      throw httpError(400, "Provide a future pickup window with an end after its start");
    }
    if (instructions && instructions.length > 1000) {
      throw httpError(400, "Instructions must be 1000 characters or fewer");
    }

    const allowlisted = isPhoneAllowlisted(phone);
    const notificationMode = allowlisted ? "notify" : "log_only";
    const n8nConfigured = Boolean(
      process.env.N8N_WEBHOOK_URL && process.env.N8N_WEBHOOK_SECRET
    );

    client = await pool.connect();
    await client.query("BEGIN");
    const transfer = await getTransfer(transferId, client);
    if (!transfer) throw httpError(404, "Transfer not found");
    if (
      getTransferParticipant(req.user, transfer) !== "donor" ||
      transfer.status !== "approved"
    ) {
      throw httpError(403, "Only the donor PHC can assign delivery for an approved transfer");
    }
    const existing = await client.query(
      "SELECT transfer_id, notification_status FROM transfer_delivery WHERE transfer_id = $1 FOR UPDATE",
      [transferId]
    );
    if (
      existing.rows.length > 0 &&
      existing.rows[0].notification_status !== "failed"
    ) {
      throw httpError(409, "Delivery has already been assigned for this transfer");
    }

    const details = await client.query(
      `
      SELECT t.quantity, t.batch_no, b.expiry_date::text AS expiry_date,
             m.name AS medicine_name, m.unit,
             donor.name AS donor_name, donor.district AS donor_district,
             donor.state AS donor_state, donor.latitude AS donor_latitude,
             donor.longitude AS donor_longitude,
             recipient.name AS recipient_name,
             recipient.district AS recipient_district,
             recipient.state AS recipient_state,
             recipient.latitude AS recipient_latitude,
             recipient.longitude AS recipient_longitude
      FROM transfer t
      JOIN medicine m ON m.medicine_id = t.medicine_id
      JOIN phc donor ON donor.phc_id = t.source_phc
      JOIN phc recipient ON recipient.phc_id = t.destination_phc
      LEFT JOIN inventory_batch b
        ON b.phc_id = t.source_phc
        AND b.medicine_id = t.medicine_id
        AND b.batch_no = t.batch_no
      WHERE t.transfer_id = $1
      `,
      [transferId]
    );
    const detailsRow = details.rows[0];
    const pickupLocation = [
      detailsRow.donor_name,
      detailsRow.donor_district,
      detailsRow.donor_state,
    ].join(", ");
    const dropoffLocation = [
      detailsRow.recipient_name,
      detailsRow.recipient_district,
      detailsRow.recipient_state,
    ].join(", ");
    const dispatchMessage = buildDispatchMessage({
      transferId,
      medicine: detailsRow.medicine_name,
      quantity: Number(detailsRow.quantity),
      unit: detailsRow.unit,
      batchNo: detailsRow.batch_no,
      expiryDate: detailsRow.expiry_date,
      pickupLocation,
      pickupCoordinates: {
        latitude: Number(detailsRow.donor_latitude),
        longitude: Number(detailsRow.donor_longitude),
      },
      dropoffLocation,
      dropoffCoordinates: {
        latitude: Number(detailsRow.recipient_latitude),
        longitude: Number(detailsRow.recipient_longitude),
      },
      driverName,
      deliveryWithinHours,
      pickupWindowStart: start.toISOString(),
      pickupWindowEnd: end.toISOString(),
      contactPhone,
      instructions: instructions || null,
    });
    const payload = {
      event_type: "transfer.delivery.dispatch_requested",
      transfer_id: transferId,
      notification_mode: notificationMode,
      driver_name: driverName,
      ...(allowlisted ? { driver_phone: phone, contact_phone: contactPhone } : {}),
      medicine: detailsRow.medicine_name,
      quantity: Number(detailsRow.quantity),
      unit: detailsRow.unit,
      batch_no: detailsRow.batch_no,
      expiry_date: detailsRow.expiry_date,
      pickup_location: pickupLocation,
      pickup_coordinates: {
        latitude: Number(detailsRow.donor_latitude),
        longitude: Number(detailsRow.donor_longitude),
      },
      dropoff_location: dropoffLocation,
      dropoff_coordinates: {
        latitude: Number(detailsRow.recipient_latitude),
        longitude: Number(detailsRow.recipient_longitude),
      },
      delivery_within_hours: deliveryWithinHours,
      pickup_window_start: start.toISOString(),
      pickup_window_end: end.toISOString(),
      instructions: instructions || null,
      dispatch_message: dispatchMessage,
    };

    if (existing.rows.length > 0) {
      await client.query(
        `
        UPDATE transfer_delivery
        SET driver_name = $2,
            driver_phone = $3,
            contact_phone = $4,
            delivery_within_hours = $5,
            pickup_window_start = $6,
            pickup_window_end = $7,
            instructions = $8,
            notification_status = 'pending',
            last_error = NULL,
            assigned_by_user_id = $9,
            updated_at = NOW()
        WHERE transfer_id = $1
        `,
        [
          transferId,
          driverName,
          allowlisted ? phone : null,
          allowlisted ? contactPhone : null,
          deliveryWithinHours,
          start.toISOString(),
          end.toISOString(),
          instructions || null,
          req.user.user_id,
        ]
      );
    } else {
      await client.query(
        `
        INSERT INTO transfer_delivery (
          transfer_id, driver_name, driver_phone, delivery_within_hours,
          pickup_window_start, pickup_window_end,
          contact_phone, instructions, assigned_by_user_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        `,
        [
          transferId,
          driverName,
          allowlisted ? phone : null,
          deliveryWithinHours,
          start.toISOString(),
          end.toISOString(),
          allowlisted ? contactPhone : null,
          instructions || null,
          req.user.user_id,
        ]
      );
    }
    await client.query(
      `
      INSERT INTO integration_outbox (
        idempotency_key, event_type, transfer_id, payload
      )
      VALUES ($1, $2, $3, $4::jsonb)
      `,
      [
        `delivery-assignment-${transferId}-${crypto.randomUUID()}`,
        payload.event_type,
        transferId,
        JSON.stringify(payload),
      ]
    );
    await insertEvent(client, {
      transferId,
      user: req.user,
      eventType: "delivery_assigned",
      message: driverName
        ? `Assigned to ${driverName}${deliveryWithinHours ? ` (deliver within ${deliveryWithinHours}h)` : ""}`
        : "Delivery assignment queued for notification",
    });
    await client.query("COMMIT");
    res.status(202).json({
      message: !n8nConfigured
        ? "Delivery assignment saved. Use WhatsApp or SMS below to notify the worker directly."
        : allowlisted
          ? "Delivery assignment saved and queued for n8n notification."
          : "Delivery assignment saved in safe demo mode (number not on allowlist). Use WhatsApp or SMS below to send from your device.",
      driver_name: driverName,
      delivery_within_hours: deliveryWithinHours,
      notification_mode: notificationMode,
      allowlisted,
      n8n_configured: n8nConfigured,
      dispatch_message: dispatchMessage,
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to assign delivery");
  } finally {
    client?.release();
  }
}

export async function updateDeliveryStatus(req, res) {
  let client;
  try {
    const transferId = Number(req.params.transferId);
    const status = String(req.body?.status || "");
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : null;
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      throw httpError(400, "Invalid transfer ID");
    }
    if (!["picked_up", "delivered", "delivery_issue"].includes(status)) {
      throw httpError(400, "Invalid delivery status");
    }
    if (status === "delivery_issue" && (!message || message.length > 1000)) {
      throw httpError(400, "A delivery issue reason of 1–1000 characters is required");
    }
    client = await pool.connect();
    await client.query("BEGIN");
    const transfer = await getTransfer(transferId, client);
    if (!transfer || transfer.status !== "approved") {
      throw httpError(404, "Approved transfer not found");
    }
    const participant = getTransferParticipant(req.user, transfer);
    const allowed =
      status === "picked_up"
        ? participant === "donor"
        : status === "delivered"
          ? participant === "requester"
          : ["donor", "requester"].includes(participant);
    if (!allowed) {
      throw httpError(403, "You cannot update this delivery status");
    }
    const current = await client.query(
      "SELECT status FROM transfer_delivery WHERE transfer_id = $1 FOR UPDATE",
      [transferId]
    );
    if (current.rows.length === 0) {
      throw httpError(409, "Delivery has not been assigned");
    }
    const previousStatus = current.rows[0].status;
    const validTransition =
      (status === "picked_up" && previousStatus === "dispatch_requested") ||
      (status === "delivered" && previousStatus === "picked_up") ||
      (status === "delivery_issue" &&
        ["dispatch_requested", "picked_up"].includes(previousStatus));
    if (!validTransition) {
      throw httpError(409, "Delivery status cannot transition from its current state");
    }
    await client.query(
      `
      UPDATE transfer_delivery
      SET status = $2, updated_at = NOW()
      WHERE transfer_id = $1
      `,
      [transferId, status]
    );
    await insertEvent(client, {
      transferId,
      user: req.user,
      eventType: `delivery_${status}`,
      message,
    });
    await client.query("COMMIT");
    res.json({ message: "Delivery status updated" });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await eventResponse(error, res, "Failed to update delivery status");
  } finally {
    client?.release();
  }
}

export async function receiveN8nDeliveryStatus(req, res) {
  const expectedSecret = process.env.N8N_CALLBACK_SECRET;
  const supplied = req.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (
    !expectedSecret ||
    Buffer.byteLength(supplied) !== Buffer.byteLength(expectedSecret) ||
    !crypto.timingSafeEqual(
      Buffer.from(supplied),
      Buffer.from(expectedSecret)
    )
  ) {
    return res.status(401).json({ error: "Unauthorized integration callback" });
  }

  const transferId = Number(req.body?.transfer_id);
  const notificationStatus = req.body?.notification_status;
  const providerMessageId =
    typeof req.body?.provider_message_id === "string"
      ? req.body.provider_message_id.slice(0, 200)
      : null;
  if (
    !Number.isSafeInteger(transferId) ||
    transferId <= 0 ||
    !["sent", "failed"].includes(notificationStatus)
  ) {
    return res.status(400).json({ error: "Invalid delivery notification status" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const delivery = await client.query(
      "SELECT transfer_id FROM transfer_delivery WHERE transfer_id = $1 FOR UPDATE",
      [transferId]
    );
    if (delivery.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Delivery assignment not found" });
    }

    await client.query(
      `
      UPDATE transfer_delivery
      SET notification_status = $2,
          driver_phone = NULL,
          contact_phone = NULL,
          provider_message_id = COALESCE($3, provider_message_id),
          last_error = CASE WHEN $2 = 'failed' THEN 'WhatsApp provider reported failure' ELSE NULL END,
          updated_at = NOW()
      WHERE transfer_id = $1
      `,
      [transferId, notificationStatus, providerMessageId]
    );
    await client.query(
      `
      UPDATE integration_outbox
      SET status = 'sent',
          sent_at = COALESCE(sent_at, NOW()),
          locked_at = NULL,
          payload = payload - 'driver_phone' - 'contact_phone'
      WHERE transfer_id = $1
        AND event_type = 'transfer.delivery.dispatch_requested'
      `,
      [transferId]
    );
    await client.query(
      `
      INSERT INTO transfer_event (transfer_id, event_type, message)
      VALUES ($1, $2, $3)
      `,
      [
        transferId,
        `notification_${notificationStatus}`,
        notificationStatus === "sent"
          ? "WhatsApp delivery notification accepted by provider"
          : "WhatsApp provider reported notification failure",
      ]
    );
    await client.query("COMMIT");
    return res.json({ message: "Notification status recorded" });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("n8n delivery callback error:", error);
    return res.status(500).json({ error: "Failed to record notification status" });
  } finally {
    client.release();
  }
}
