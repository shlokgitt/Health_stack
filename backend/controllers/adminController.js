import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { projectBatchWaste } from "../services/expiry.js";
import { getMetricsSnapshot } from "../services/metrics.js";
import {
  isAdminUser,
  isPhcInAdminScope,
  maskPhone,
  phcScopeCondition,
} from "../services/adminScope.js";

const STALLED_HOURS = 24;

export function getAdminMetrics(req, res) {
  if (!requireAdmin(req, res)) return;
  res.json(getMetricsSnapshot());
}

function requireAdmin(req, res) {
  if (!isAdminUser(req.user)) {
    res.status(403).json({ error: "Administrator access required" });
    return false;
  }
  return true;
}

function transferScopeWhere(user, startIndex = 1) {
  const donorScope = phcScopeCondition(user, "donor", startIndex);
  const recipientScope = phcScopeCondition(
    user,
    "recipient",
    startIndex + donorScope.params.length
  );
  if (donorScope.sql === "TRUE" && recipientScope.sql === "TRUE") {
    return { sql: "TRUE", params: [] };
  }
  return {
    sql: `((${donorScope.sql}) OR (${recipientScope.sql}))`,
    params: [...donorScope.params, ...recipientScope.params],
  };
}

export async function getAdminOverview(req, res) {
  if (!requireAdmin(req, res)) return;

  try {
    const scope = phcScopeCondition(req.user, "p", 1);
    const tScope = transferScopeWhere(req.user, 1);

    const [phcsResult, inventoryRows, batchResult, transferResult, outboxResult] =
      await Promise.all([
        pool.query(
          `
          SELECT p.phc_id, p.name, p.district, p.state
          FROM phc p
          WHERE p.is_active = TRUE AND ${scope.sql}
          ORDER BY p.state, p.district, p.name
          `,
          scope.params
        ),
        loadInventoryWithRisk({ includeForecast: true }),
        pool.query(
          `
          WITH asof AS (SELECT MAX(date) AS d FROM consumption)
          SELECT b.phc_id, b.medicine_id, b.batch_no, b.quantity,
                 b.expiry_date::text AS expiry_date,
                 asof.d::text AS as_of
          FROM inventory_batch b
          JOIN phc p ON p.phc_id = b.phc_id AND p.is_active = TRUE
          CROSS JOIN asof
          WHERE b.quantity > 0 AND ${scope.sql}
          ORDER BY b.phc_id, b.medicine_id, b.expiry_date
          `,
          scope.params
        ),
        pool.query(
          `
          SELECT t.transfer_id, t.status, t.quantity, t.projected_waste_avoided,
                 t.updated_at, t.source_phc, t.destination_phc,
                 d.status AS delivery_status,
                 d.notification_status,
                 (
                   t.status IN ('proposed', 'partial_offered', 'requester_accepted')
                   AND t.updated_at < NOW() - ($${tScope.params.length + 1} * INTERVAL '1 hour')
                 ) AS is_stalled
          FROM transfer t
          JOIN phc donor ON donor.phc_id = t.source_phc
          JOIN phc recipient ON recipient.phc_id = t.destination_phc
          LEFT JOIN transfer_delivery d ON d.transfer_id = t.transfer_id
          WHERE ${tScope.sql}
          `,
          [...tScope.params, STALLED_HOURS]
        ),
        pool.query(
          `
          SELECT o.status, COUNT(*)::int AS count
          FROM integration_outbox o
          JOIN transfer t ON t.transfer_id = o.transfer_id
          JOIN phc donor ON donor.phc_id = t.source_phc
          JOIN phc recipient ON recipient.phc_id = t.destination_phc
          WHERE ${tScope.sql}
          GROUP BY o.status
          `,
          tScope.params
        ),
      ]);

    const phcIds = new Set(phcsResult.rows.map((p) => p.phc_id));
    const scopedInventory = inventoryRows.filter((row) =>
      phcIds.has(row.phc_id)
    );
    const invByKey = new Map(
      scopedInventory.map((row) => [`${row.phc_id}|${row.medicine_id}`, row])
    );

    const asOfDate = batchResult.rows[0]?.as_of || null;
    const batchGroups = new Map();
    for (const batch of batchResult.rows) {
      const key = `${batch.phc_id}|${batch.medicine_id}`;
      if (!batchGroups.has(key)) batchGroups.set(key, []);
      batchGroups.get(key).push(batch);
    }

    let projectedWasteUnits = 0;
    const wasteByPhc = new Map();
    if (asOfDate) {
      for (const [key, batches] of batchGroups) {
        const inv = invByKey.get(key);
        const projected = projectBatchWaste(
          batches,
          Number(inv?.avg_daily_consumption || 0),
          asOfDate
        );
        const waste = projected.reduce(
          (sum, item) => sum + Number(item.projected_waste || 0),
          0
        );
        projectedWasteUnits += waste;
        const phcId = batches[0].phc_id;
        wasteByPhc.set(phcId, (wasteByPhc.get(phcId) || 0) + waste);
      }
    }

    const districtMap = new Map();
    for (const phc of phcsResult.rows) {
      const key = `${phc.state}|${phc.district}`;
      if (!districtMap.has(key)) {
        districtMap.set(key, {
          state: phc.state,
          district: phc.district,
          phc_count: 0,
          critical_alerts: 0,
          warning_alerts: 0,
          projected_waste_units: 0,
          open_transfers: 0,
          stalled_transfers: 0,
          delivery_issues: 0,
        });
      }
      const entry = districtMap.get(key);
      entry.phc_count += 1;
      entry.projected_waste_units += wasteByPhc.get(phc.phc_id) || 0;
    }

    const phcLocation = new Map(
      phcsResult.rows.map((p) => [p.phc_id, `${p.state}|${p.district}`])
    );
    let criticalAlertCount = 0;
    let warningAlertCount = 0;
    for (const row of scopedInventory) {
      const dEntry = districtMap.get(`${row.state}|${row.district}`);
      if (row.ui_risk_level === "CRITICAL") {
        criticalAlertCount += 1;
        if (dEntry) dEntry.critical_alerts += 1;
      } else if (row.ui_risk_level === "WARNING") {
        warningAlertCount += 1;
        if (dEntry) dEntry.warning_alerts += 1;
      }
    }

    let openTransferCount = 0;
    let stalledTransferCount = 0;
    let approvedTransferCount = 0;
    let activeDeliveryCount = 0;
    let deliveryIssueCount = 0;
    let wasteAvoidedTotal = 0;

    for (const t of transferResult.rows) {
      const isOpen = ["proposed", "partial_offered", "requester_accepted"].includes(
        t.status
      );
      if (isOpen) openTransferCount += 1;
      if (t.is_stalled) stalledTransferCount += 1;
      if (t.status === "approved") {
        approvedTransferCount += 1;
        wasteAvoidedTotal += Number(t.projected_waste_avoided || 0);
      }
      if (["dispatch_requested", "picked_up"].includes(t.delivery_status)) {
        activeDeliveryCount += 1;
      }
      const hasIssue =
        t.delivery_status === "delivery_issue" ||
        t.notification_status === "failed";
      if (hasIssue) deliveryIssueCount += 1;

      const touched = new Set([
        phcLocation.get(t.source_phc),
        phcLocation.get(t.destination_phc),
      ]);
      for (const locKey of touched) {
        if (!locKey) continue;
        const dEntry = districtMap.get(locKey);
        if (!dEntry) continue;
        if (isOpen) dEntry.open_transfers += 1;
        if (t.is_stalled) dEntry.stalled_transfers += 1;
        if (hasIssue) dEntry.delivery_issues += 1;
      }
    }

    const outboxCounts = { pending: 0, processing: 0, sent: 0, failed: 0 };
    for (const row of outboxResult.rows) {
      outboxCounts[row.status] = row.count;
    }

    const districts = [...districtMap.values()].sort(
      (a, b) =>
        b.stalled_transfers - a.stalled_transfers ||
        b.delivery_issues - a.delivery_issues ||
        b.critical_alerts - a.critical_alerts ||
        a.district.localeCompare(b.district)
    );

    res.json({
      scope: {
        role: req.user.role,
        assigned_state: req.user.assigned_state,
        assigned_district: req.user.assigned_district,
        label: req.user.assigned_district
          ? `${req.user.assigned_district}, ${req.user.assigned_state}`
          : req.user.assigned_state || "All States",
      },
      as_of_date: asOfDate,
      stalled_hours_threshold: STALLED_HOURS,
      kpis: {
        active_phc_count: phcsResult.rows.length,
        critical_alert_count: criticalAlertCount,
        warning_alert_count: warningAlertCount,
        projected_waste_units: projectedWasteUnits,
        open_transfer_count: openTransferCount,
        stalled_transfer_count: stalledTransferCount,
        approved_transfer_count: approvedTransferCount,
        active_delivery_count: activeDeliveryCount,
        delivery_issue_count: deliveryIssueCount,
        waste_avoided_units: wasteAvoidedTotal,
        attention_count: stalledTransferCount + deliveryIssueCount,
      },
      outbox: outboxCounts,
      districts,
    });
  } catch (error) {
    console.error("Admin overview error:", error);
    res.status(500).json({ error: "Failed to load administrator overview" });
  }
}

export async function listAdminTransfers(req, res) {
  if (!requireAdmin(req, res)) return;

  try {
    const status = req.query.status ? String(req.query.status) : null;
    const attention = req.query.attention ? String(req.query.attention) : null;
    const allowedStatuses = new Set([
      "proposed",
      "partial_offered",
      "requester_accepted",
      "approved",
      "rejected",
      "offer_declined",
      "cancelled",
    ]);
    if (status && !allowedStatuses.has(status)) {
      return res.status(400).json({ error: "Invalid transfer status" });
    }

    const scope = transferScopeWhere(req.user, 1);
    const params = [...scope.params];
    const filters = [scope.sql];
    let stalledParam = null;

    if (status) {
      params.push(status);
      filters.push(`t.status = $${params.length}`);
    }
    if (attention === "stalled") {
      params.push(STALLED_HOURS);
      stalledParam = `$${params.length}`;
      filters.push(
        `t.status IN ('proposed', 'partial_offered', 'requester_accepted') AND t.updated_at < NOW() - (${stalledParam} * INTERVAL '1 hour')`
      );
    } else if (attention === "delivery_issue") {
      filters.push(
        `(d.status = 'delivery_issue' OR d.notification_status = 'failed')`
      );
    } else if (attention === "open") {
      filters.push(
        `t.status IN ('proposed', 'partial_offered', 'requester_accepted')`
      );
    }

    const limit = Math.min(
      Math.max(parseInt(req.query.limit || "100", 10) || 100, 1),
      200
    );
    const offset = Math.max(parseInt(req.query.offset || "0", 10) || 0, 0);
    const countParams = [...params];
    const paginationParams = [...params];
    if (!stalledParam) {
      paginationParams.push(STALLED_HOURS);
      stalledParam = `$${paginationParams.length}`;
    }
    paginationParams.push(limit, offset);
    const limitParam = `$${paginationParams.length - 1}`;
    const offsetParam = `$${paginationParams.length}`;

    const [countResult, result] = await Promise.all([
      pool.query(
        `
        SELECT COUNT(*)::int AS total
        FROM transfer t
        JOIN phc donor ON donor.phc_id = t.source_phc
        JOIN phc recipient ON recipient.phc_id = t.destination_phc
        LEFT JOIN transfer_delivery d ON d.transfer_id = t.transfer_id
        WHERE ${filters.join(" AND ")}
        `,
        countParams
      ),
      pool.query(
        `
        SELECT t.transfer_id, t.source_phc, donor.name AS source_phc_name,
               donor.district AS source_district, donor.state AS source_state,
               t.destination_phc, recipient.name AS destination_phc_name,
               recipient.district AS destination_district, recipient.state AS destination_state,
               t.medicine_id, m.name AS medicine_name, m.unit,
               t.batch_no, b.expiry_date::text AS expiry_date,
               t.quantity, t.requested_quantity, t.offered_quantity,
               t.offer_message, t.unable_reason, t.proposal_reason,
               t.projected_waste_avoided, t.distance_km, t.status,
               t.created_at, t.updated_at,
               d.status AS delivery_status,
               d.notification_status,
               d.driver_name,
               d.delivery_within_hours,
               d.last_error AS delivery_last_error,
               le.event_type AS latest_event_type,
               le.message AS latest_event_message,
               le.created_at AS latest_event_at,
               (
                 t.status IN ('proposed', 'partial_offered', 'requester_accepted')
                 AND t.updated_at < NOW() - (${stalledParam} * INTERVAL '1 hour')
               ) AS is_stalled,
               (
                 d.status = 'delivery_issue' OR d.notification_status = 'failed'
               ) AS has_delivery_issue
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
        WHERE ${filters.join(" AND ")}
        ORDER BY
          CASE
            WHEN d.status = 'delivery_issue' OR d.notification_status = 'failed' THEN 0
            WHEN t.status IN ('proposed', 'partial_offered', 'requester_accepted')
                 AND t.updated_at < NOW() - (${stalledParam} * INTERVAL '1 hour') THEN 1
            WHEN t.status IN ('proposed', 'partial_offered', 'requester_accepted') THEN 2
            ELSE 3
          END,
          t.updated_at DESC,
          t.transfer_id DESC
        LIMIT ${limitParam}
        OFFSET ${offsetParam}
        `,
        paginationParams
      ),
    ]);

    const total = countResult.rows[0]?.total ?? result.rows.length;
    res.json({
      total,
      limit,
      offset,
      has_more: offset + result.rows.length < total,
      count: result.rows.length,
      transfers: result.rows,
    });
  } catch (error) {
    console.error("Admin transfers list error:", error);
    res.status(500).json({ error: "Failed to load transfer oversight list" });
  }
}

export async function getAdminTransferDetail(req, res) {
  if (!requireAdmin(req, res)) return;

  try {
    const transferId = Number(req.params.transferId);
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      return res.status(400).json({ error: "Invalid transfer ID" });
    }

    const detailResult = await pool.query(
      `
      SELECT t.*, donor.name AS source_phc_name,
             donor.district AS source_district, donor.state AS source_state,
             recipient.name AS destination_phc_name,
             recipient.district AS destination_district,
             recipient.state AS destination_state,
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
    );
    const row = detailResult.rows[0];
    if (!row) return res.status(404).json({ error: "Transfer not found" });

    const inScope =
      isPhcInAdminScope(req.user, {
        state: row.source_state,
        district: row.source_district,
      }) ||
      isPhcInAdminScope(req.user, {
        state: row.destination_state,
        district: row.destination_district,
      });
    if (!inScope) {
      return res.status(403).json({
        error: "This transfer is outside your assigned jurisdiction",
      });
    }

    const [events, delivery, outbox] = await Promise.all([
      pool.query(
        `
        SELECT e.event_id, e.actor_phc_id, p.name AS actor_phc_name,
               u.username AS actor_username, u.role AS actor_role,
               e.event_type, e.message, e.quantity, e.created_at
        FROM transfer_event e
        LEFT JOIN phc p ON p.phc_id = e.actor_phc_id
        LEFT JOIN app_user u ON u.user_id = e.actor_user_id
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
               last_error, driver_phone, contact_phone, updated_at
        FROM transfer_delivery
        WHERE transfer_id = $1
        `,
        [transferId]
      ),
      pool.query(
        `
        SELECT outbox_id, idempotency_key, event_type, status,
               attempts, available_at, sent_at, last_error, created_at
        FROM integration_outbox
        WHERE transfer_id = $1
        ORDER BY created_at DESC, outbox_id DESC
        `,
        [transferId]
      ),
    ]);

    const deliveryRow = delivery.rows[0]
      ? {
          status: delivery.rows[0].status,
          notification_status: delivery.rows[0].notification_status,
          driver_name: delivery.rows[0].driver_name,
          delivery_within_hours: delivery.rows[0].delivery_within_hours,
          pickup_window_start: delivery.rows[0].pickup_window_start,
          pickup_window_end: delivery.rows[0].pickup_window_end,
          instructions: delivery.rows[0].instructions,
          provider_message_id: delivery.rows[0].provider_message_id,
          last_error: delivery.rows[0].last_error,
          updated_at: delivery.rows[0].updated_at,
          driver_phone_masked: maskPhone(delivery.rows[0].driver_phone),
          contact_phone_masked: maskPhone(delivery.rows[0].contact_phone),
        }
      : null;

    res.json({
      transfer: row,
      events: events.rows,
      delivery: deliveryRow,
      outbox: outbox.rows,
    });
  } catch (error) {
    console.error("Admin transfer detail error:", error);
    res.status(500).json({ error: "Failed to load transfer details" });
  }
}

export async function addAdminTransferComment(req, res) {
  if (!requireAdmin(req, res)) return;

  let client;
  try {
    const transferId = Number(req.params.transferId);
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      return res.status(400).json({ error: "Invalid transfer ID" });
    }
    if (!message || message.length > 1000) {
      return res
        .status(400)
        .json({ error: "Admin note must contain 1–1000 characters" });
    }

    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      `
      SELECT t.transfer_id, donor.state AS source_state, donor.district AS source_district,
             recipient.state AS destination_state, recipient.district AS destination_district
      FROM transfer t
      JOIN phc donor ON donor.phc_id = t.source_phc
      JOIN phc recipient ON recipient.phc_id = t.destination_phc
      WHERE t.transfer_id = $1
      FOR UPDATE OF t
      `,
      [transferId]
    );
    const row = result.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Transfer not found" });
    }
    const inScope =
      isPhcInAdminScope(req.user, {
        state: row.source_state,
        district: row.source_district,
      }) ||
      isPhcInAdminScope(req.user, {
        state: row.destination_state,
        district: row.destination_district,
      });
    if (!inScope) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        error: "This transfer is outside your assigned jurisdiction",
      });
    }

    await client.query(
      `
      INSERT INTO transfer_event (
        transfer_id, actor_user_id, actor_phc_id, event_type, message
      )
      VALUES ($1, $2, NULL, 'admin_comment', $3)
      `,
      [transferId, req.user.user_id, message]
    );
    await client.query(
      "UPDATE transfer SET updated_at = NOW() WHERE transfer_id = $1",
      [transferId]
    );
    await client.query("COMMIT");
    res.status(201).json({ message: "Admin escalation note recorded" });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Admin comment error:", error);
    res.status(500).json({ error: "Failed to record admin note" });
  } finally {
    client?.release();
  }
}

export async function listAdminOutbox(req, res) {
  if (!requireAdmin(req, res)) return;

  try {
    const scope = transferScopeWhere(req.user, 1);
    const result = await pool.query(
      `
      SELECT o.outbox_id, o.idempotency_key, o.event_type, o.transfer_id,
             o.status, o.attempts, o.available_at, o.sent_at,
             o.last_error, o.created_at,
             donor.name AS source_phc_name,
             recipient.name AS destination_phc_name,
             m.name AS medicine_name,
             t.quantity, m.unit
      FROM integration_outbox o
      JOIN transfer t ON t.transfer_id = o.transfer_id
      JOIN phc donor ON donor.phc_id = t.source_phc
      JOIN phc recipient ON recipient.phc_id = t.destination_phc
      JOIN medicine m ON m.medicine_id = t.medicine_id
      WHERE ${scope.sql}
      ORDER BY
        CASE o.status WHEN 'failed' THEN 0 WHEN 'pending' THEN 1 WHEN 'processing' THEN 2 ELSE 3 END,
        o.created_at DESC
      LIMIT 100
      `,
      scope.params
    );

    res.json({ count: result.rows.length, events: result.rows });
  } catch (error) {
    console.error("Admin outbox list error:", error);
    res.status(500).json({ error: "Failed to load notification outbox" });
  }
}

export async function retryAdminOutbox(req, res) {
  if (!requireAdmin(req, res)) return;

  let client;
  try {
    const outboxId = Number(req.params.outboxId);
    if (!Number.isSafeInteger(outboxId) || outboxId <= 0) {
      return res.status(400).json({ error: "Invalid outbox ID" });
    }

    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      `
      SELECT o.outbox_id, o.transfer_id, o.status,
             donor.state AS source_state, donor.district AS source_district,
             recipient.state AS destination_state, recipient.district AS destination_district
      FROM integration_outbox o
      JOIN transfer t ON t.transfer_id = o.transfer_id
      JOIN phc donor ON donor.phc_id = t.source_phc
      JOIN phc recipient ON recipient.phc_id = t.destination_phc
      WHERE o.outbox_id = $1
      FOR UPDATE OF o
      `,
      [outboxId]
    );
    const row = result.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Outbox event not found" });
    }
    const inScope =
      isPhcInAdminScope(req.user, {
        state: row.source_state,
        district: row.source_district,
      }) ||
      isPhcInAdminScope(req.user, {
        state: row.destination_state,
        district: row.destination_district,
      });
    if (!inScope) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        error: "This event is outside your assigned jurisdiction",
      });
    }
    if (row.status !== "failed") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "Only failed notification events can be retried",
      });
    }

    await client.query(
      `
      UPDATE integration_outbox
      SET status = 'pending',
          attempts = 0,
          available_at = NOW(),
          last_error = NULL
      WHERE outbox_id = $1
      `,
      [outboxId]
    );
    await client.query(
      `
      UPDATE transfer_delivery
      SET notification_status = 'pending',
          last_error = NULL,
          updated_at = NOW()
      WHERE transfer_id = $1
      `,
      [row.transfer_id]
    );
    await client.query(
      `
      INSERT INTO transfer_event (
        transfer_id, actor_user_id, actor_phc_id, event_type, message
      )
      VALUES ($1, $2, NULL, 'admin_retry_notification', 'Administrator queued failed notification for retry')
      `,
      [row.transfer_id, req.user.user_id]
    );
    await client.query("COMMIT");
    res.json({ message: "Notification queued for retry" });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Admin outbox retry error:", error);
    res.status(500).json({ error: "Failed to retry notification" });
  } finally {
    client?.release();
  }
}
