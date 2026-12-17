import { pool } from "../models/db.js";
import { loadInventoryWithRisk } from "../services/riskRows.js";
import { projectBatchWaste } from "../services/expiry.js";
import {
  findEarliestFeasibleBatch,
  transferReason,
} from "../services/expiryRedistribution.js";

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function canManageTransfer(user, sourcePhc, destinationPhc) {
  return (
    ["DISTRICT_ADMIN", "STATE_ADMIN"].includes(user?.role) ||
    user?.phc_id === sourcePhc ||
    user?.phc_id === destinationPhc
  );
}

function explanationText(explanation) {
  if (typeof explanation === "string") return explanation;
  if (explanation && typeof explanation.en === "string") return explanation.en;
  return null;
}

function donorFloor(row) {
  return Math.ceil(
    Math.max(
      2 * Number(row.lead_time_days) * Number(row.avg_daily_consumption),
      Number(row.minimum_stock)
    )
  );
}

function destinationNeed(row, currentStock) {
  const target = Math.ceil(
    3 * Number(row.lead_time_days) * Number(row.avg_daily_consumption)
  );
  return Math.max(target - currentStock, 0);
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

  const coordinates = [
    source.latitude,
    source.longitude,
    destination.latitude,
    destination.longitude,
  ].map(Number);
  if (!coordinates.every(Number.isFinite)) return null;

  const [latitude1, longitude1, latitude2, longitude2] = coordinates;
  const toRadians = (value) => (value * Math.PI) / 180;
  const dLatitude = toRadians(latitude2 - latitude1);
  const dLongitude = toRadians(longitude2 - longitude1);
  const haversine =
    Math.sin(dLatitude / 2) ** 2 +
    Math.cos(toRadians(latitude1)) *
      Math.cos(toRadians(latitude2)) *
      Math.sin(dLongitude / 2) ** 2;
  return Number(
    (6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))).toFixed(1)
  );
}

export async function listTransfers(req, res) {
  try {
    const status = req.query.status;
    const allowedStatuses = new Set([
      "proposed",
      "approved",
      "rejected",
    ]);
    if (status && !allowedStatuses.has(status)) {
      return res.status(400).json({ error: "Invalid transfer status" });
    }

    const result = await pool.query(
      `
      SELECT t.transfer_id, t.source_phc, sp.name AS source_phc_name,
             t.destination_phc, dp.name AS destination_phc_name,
             t.medicine_id, m.name AS medicine_name, m.unit,
             t.batch_no, b.expiry_date::text AS expiry_date,
             t.quantity, t.projected_waste_avoided, t.distance_km,
             t.status, t.proposal_reason,
             t.explanation, t.created_at
      FROM transfer t
      JOIN phc sp ON sp.phc_id = t.source_phc
      JOIN phc dp ON dp.phc_id = t.destination_phc
      JOIN medicine m ON m.medicine_id = t.medicine_id
      LEFT JOIN inventory_batch b
        ON b.phc_id = t.source_phc
        AND b.medicine_id = t.medicine_id
        AND b.batch_no = t.batch_no
      WHERE ($1::varchar IS NULL OR t.status = $1)
      ORDER BY
        CASE t.status WHEN 'proposed' THEN 0 ELSE 1 END,
        t.created_at DESC
      LIMIT 200
      `,
      [status || null]
    );

    res.json({ count: result.rows.length, transfers: result.rows });
  } catch (error) {
    console.error("Transfer list error:", error);
    res.status(500).json({ error: "Failed to list transfers" });
  }
}

export async function createTransferProposal(req, res) {
  try {
    const {
      source_phc,
      destination_phc,
      medicine_id,
      batch_no,
      quantity,
      distance_km,
      explanation,
      reason,
    } = req.body;
    const transferQuantity = Number(quantity);

    if (
      !source_phc ||
      !destination_phc ||
      !medicine_id ||
      !batch_no ||
      !Number.isSafeInteger(transferQuantity) ||
      transferQuantity <= 0
    ) {
      return res.status(400).json({
        error:
          "source_phc, destination_phc, medicine_id, batch_no and a positive integer quantity are required",
      });
    }
    if (source_phc === destination_phc) {
      return res.status(400).json({
        error: "Source and destination PHCs must be different",
      });
    }
    if (!canManageTransfer(req.user, source_phc, destination_phc)) {
      return res.status(403).json({
        error: "Only staff at either PHC or a district/state administrator can propose this transfer",
      });
    }
    if (
      distance_km != null &&
      (!Number.isFinite(Number(distance_km)) || Number(distance_km) < 0)
    ) {
      return res.status(400).json({ error: "distance_km must be non-negative" });
    }

    const [asOfResult, inventory] = await Promise.all([
      pool.query(
      "SELECT MAX(date)::text AS as_of_date FROM consumption"
      ),
      loadInventoryWithRisk({ medicineId: medicine_id }),
    ]);
    const asOfDate = asOfResult.rows[0]?.as_of_date;
    if (!asOfDate) {
      return res.status(503).json({
        error: "Cannot create a proposal without a consumption as-of date",
      });
    }

    const source = inventory.find((row) => row.phc_id === source_phc);
    const destination = inventory.find(
      (row) => row.phc_id === destination_phc
    );
    if (!source || !destination) {
      return res.status(404).json({
        error: "Source or destination inventory was not found",
      });
    }
    const actualDistance = distanceBetweenPhcs(source, destination);
    if (actualDistance == null) {
      return res.status(409).json({
        error: "Source or destination PHC coordinates are unavailable",
      });
    }
    if (actualDistance > 250) {
      return res.status(409).json({
        error: "Transfers are limited to PHCs within 250 km",
      });
    }

    const batchResult = await pool.query(
      `
      SELECT phc_id, medicine_id, batch_no, quantity,
             expiry_date::text AS expiry_date
      FROM inventory_batch
      WHERE phc_id = $1 AND medicine_id = $2 AND quantity > 0
      ORDER BY expiry_date, batch_no
      `,
      [source_phc, medicine_id]
    );
    const batches = projectBatchWaste(
      batchResult.rows,
      Number(source.avg_daily_consumption),
      asOfDate
    );
    const selectedPlan = findEarliestFeasibleBatch({
      batches,
      donorSurplus: Math.max(
        Number(source.current_stock) - donorFloor(source),
        0
      ),
      destinationNeed: destinationNeed(
        destination,
        Number(destination.current_stock)
      ),
      receiverDailyDemand: Number(destination.avg_daily_consumption),
    });
    if (
      !selectedPlan ||
      selectedPlan.batch.batch_no !== batch_no ||
      transferQuantity > selectedPlan.plan.quantity
    ) {
      return res.status(409).json({
        error: "The transfer exceeds current donor surplus or recipient capacity, or does not use the earliest feasible batch",
      });
    }
    const wasteAvoided = Math.min(
      transferQuantity,
      Number(selectedPlan.batch.projected_waste)
    );

    const explanationValue = explanationText(explanation);
    const result = await pool.query(
      `
      INSERT INTO transfer (
        source_phc, destination_phc, medicine_id, batch_no, quantity,
        projected_waste_avoided, distance_km, status, proposal_reason,
        explanation
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'proposed', $8, $9)
      RETURNING *
      `,
      [
        source_phc,
        destination_phc,
        medicine_id,
        batch_no,
        transferQuantity,
        wasteAvoided,
        actualDistance,
        typeof reason === "string" ? reason : null,
        explanationValue,
      ]
    );

    res.status(201).json({
      message: "Transfer proposed for approval",
      transfer: result.rows[0],
    });
  } catch (error) {
    console.error("Transfer proposal error:", error);
    res.status(500).json({ error: "Failed to create transfer proposal" });
  }
}

export async function approveTransfer(req, res) {
  let client;
  let transactionOpen = false;

  try {
    const transferId = Number(req.params.transferId);
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      return res.status(400).json({ error: "Invalid transfer ID" });
    }

    const preliminaryResult = await pool.query(
      "SELECT * FROM transfer WHERE transfer_id = $1",
      [transferId]
    );
    const preliminary = preliminaryResult.rows[0];
    if (!preliminary) throw httpError(404, "Transfer proposal not found");
    if (preliminary.status !== "proposed") {
      throw httpError(409, "Only proposed transfers can be approved");
    }
    if (
      !canManageTransfer(
        req.user,
        preliminary.source_phc,
        preliminary.destination_phc
      )
    ) {
      throw httpError(
        403,
        "Only staff at either PHC or a district/state administrator can decide this transfer"
      );
    }
    const planningRows = await loadInventoryWithRisk({
      medicineId: preliminary.medicine_id,
    });
    const planningByPhc = new Map(
      planningRows.map((row) => [row.phc_id, row])
    );
    const sourcePlanningRow = planningByPhc.get(preliminary.source_phc);
    const destinationPlanningRow = planningByPhc.get(
      preliminary.destination_phc
    );
    if (!sourcePlanningRow || !destinationPlanningRow) {
      throw httpError(409, "Source or destination inventory is unavailable");
    }

    client = await pool.connect();
    await client.query("BEGIN");
    transactionOpen = true;

    const transferResult = await client.query(
      "SELECT * FROM transfer WHERE transfer_id = $1 FOR UPDATE",
      [transferId]
    );
    const transfer = transferResult.rows[0];
    if (!transfer) throw httpError(404, "Transfer proposal not found");
    if (transfer.status !== "proposed") {
      throw httpError(409, "Only proposed transfers can be approved");
    }
    if (
      !canManageTransfer(
        req.user,
        transfer.source_phc,
        transfer.destination_phc
      )
    ) {
      throw httpError(
        403,
        "Only staff at either PHC or a district/state administrator can decide this transfer"
      );
    }
    if (transfer.source_phc === transfer.destination_phc) {
      throw httpError(409, "Source and destination PHCs must be different");
    }
    if (!Number.isSafeInteger(Number(transfer.quantity)) || Number(transfer.quantity) <= 0) {
      throw httpError(409, "Transfer quantity is invalid");
    }
    if (!transfer.batch_no) {
      throw httpError(409, "Transfer proposal has no donor batch; create a new proposal");
    }

    const asOfResult = await client.query(
      "SELECT MAX(date)::text AS as_of_date FROM consumption"
    );
    const asOfDate = asOfResult.rows[0]?.as_of_date;
    if (!asOfDate) {
      throw httpError(503, "Cannot approve a transfer without a consumption as-of date");
    }

    const snapshots = await client.query(
      `
      SELECT phc_id, current_stock
      FROM inventory
      WHERE phc_id = ANY($1::varchar[])
        AND medicine_id = $2
        AND date = $3
      ORDER BY phc_id
      FOR UPDATE
      `,
      [
        [transfer.source_phc, transfer.destination_phc],
        transfer.medicine_id,
        asOfDate,
      ]
    );
    const snapshotByPhc = new Map(
      snapshots.rows.map((row) => [row.phc_id, Number(row.current_stock)])
    );
    const sourceStock = snapshotByPhc.get(transfer.source_phc);
    const destinationStock = snapshotByPhc.get(transfer.destination_phc);
    if (sourceStock == null || destinationStock == null) {
      throw httpError(409, "Inventory snapshots are missing for the as-of date");
    }
    if (sourceStock < Number(transfer.quantity)) {
      throw httpError(409, "Donor inventory no longer has enough stock");
    }

    const batchResult = await client.query(
      `
      SELECT phc_id, medicine_id, batch_no, quantity,
             expiry_date::text AS expiry_date
      FROM inventory_batch
      WHERE phc_id = $1 AND medicine_id = $2 AND quantity > 0
      ORDER BY expiry_date, batch_no
      FOR UPDATE
      `,
      [transfer.source_phc, transfer.medicine_id]
    );
    const batches = projectBatchWaste(
      batchResult.rows,
      Number(sourcePlanningRow.avg_daily_consumption),
      asOfDate
    );
    const selectedPlan = findEarliestFeasibleBatch({
      batches,
      donorSurplus: Math.max(
        sourceStock - donorFloor(sourcePlanningRow),
        0
      ),
      destinationNeed: destinationNeed(
        destinationPlanningRow,
        destinationStock
      ),
      receiverDailyDemand: Number(
        destinationPlanningRow.avg_daily_consumption
      ),
    });
    if (
      !selectedPlan ||
      selectedPlan.batch.batch_no !== transfer.batch_no ||
      Number(transfer.quantity) > selectedPlan.plan.quantity
    ) {
      throw httpError(
        409,
        "Inventory changed; the donor floor, recipient expiry capacity, or earliest-batch rule would be violated"
      );
    }
    const wasteAvoided = Math.min(
      Number(transfer.quantity),
      Number(selectedPlan.batch.projected_waste)
    );
    const updatedReason = transferReason(selectedPlan.batch, {
      quantity: Number(transfer.quantity),
      projected_waste_avoided: wasteAvoided,
    });

    const receivedBatchNo = `T-${transfer.transfer_id}`;
    await client.query(
      `
      UPDATE inventory_batch
      SET quantity = quantity - $1
      WHERE phc_id = $2 AND medicine_id = $3 AND batch_no = $4
      `,
      [
        transfer.quantity,
        transfer.source_phc,
        transfer.medicine_id,
        transfer.batch_no,
      ]
    );
    await client.query(
      `
      INSERT INTO inventory_batch (
        phc_id, medicine_id, batch_no, quantity, received_date, expiry_date
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [
        transfer.destination_phc,
        transfer.medicine_id,
        receivedBatchNo,
        transfer.quantity,
        asOfDate,
        selectedPlan.batch.expiry_date,
      ]
    );

    const sourceUpdate = await client.query(
      `
      UPDATE inventory
      SET current_stock = current_stock - $1
      WHERE phc_id = $2 AND medicine_id = $3 AND date = $4
      `,
      [
        transfer.quantity,
        transfer.source_phc,
        transfer.medicine_id,
        asOfDate,
      ]
    );
    const destinationUpdate = await client.query(
      `
      UPDATE inventory
      SET current_stock = current_stock + $1
      WHERE phc_id = $2 AND medicine_id = $3 AND date = $4
      `,
      [
        transfer.quantity,
        transfer.destination_phc,
        transfer.medicine_id,
        asOfDate,
      ]
    );
    if (sourceUpdate.rowCount !== 1 || destinationUpdate.rowCount !== 1) {
      throw httpError(409, "Inventory snapshots changed while applying the transfer");
    }

    const approved = await client.query(
      `
      UPDATE transfer
      SET status = 'approved',
          inventory_applied_at = NOW(),
          projected_waste_avoided = $2,
          proposal_reason = $3
      WHERE transfer_id = $1
      RETURNING *
      `,
      [transfer.transfer_id, wasteAvoided, updatedReason]
    );
    await client.query("COMMIT");
    transactionOpen = false;

    res.json({
      message: "Transfer approved and inventory updated",
      transfer: approved.rows[0],
    });
  } catch (error) {
    if (transactionOpen && client) await client.query("ROLLBACK");
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("Transfer approval error:", error);
    res.status(500).json({ error: "Failed to approve transfer" });
  } finally {
    client?.release();
  }
}

export async function rejectTransfer(req, res) {
  let client;
  let transactionOpen = false;
  try {
    const transferId = Number(req.params.transferId);
    if (!Number.isSafeInteger(transferId) || transferId <= 0) {
      return res.status(400).json({ error: "Invalid transfer ID" });
    }

    client = await pool.connect();
    await client.query("BEGIN");
    transactionOpen = true;
    const result = await client.query(
      "SELECT * FROM transfer WHERE transfer_id = $1 FOR UPDATE",
      [transferId]
    );
    const transfer = result.rows[0];
    if (!transfer) throw httpError(404, "Transfer proposal not found");
    if (transfer.status !== "proposed") {
      throw httpError(409, "Only proposed transfers can be rejected");
    }
    if (!canManageTransfer(req.user, transfer.source_phc, transfer.destination_phc)) {
      throw httpError(403, "Only staff at either PHC or a district/state administrator can decide this transfer");
    }

    const rejected = await client.query(
      `
      UPDATE transfer
      SET status = 'rejected'
      WHERE transfer_id = $1
      RETURNING *
      `,
      [transfer.transfer_id]
    );
    await client.query("COMMIT");
    transactionOpen = false;
    res.json({
      message: "Transfer rejected",
      transfer: rejected.rows[0],
    });
  } catch (error) {
    if (transactionOpen && client) await client.query("ROLLBACK");
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("Transfer rejection error:", error);
    res.status(500).json({ error: "Failed to reject transfer" });
  } finally {
    client?.release();
  }
}
