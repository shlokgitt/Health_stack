import axios from "axios";
import { pool } from "../models/db.js";

const RETRY_LIMIT = 5;

async function claimNextEvent() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `
      SELECT outbox_id, idempotency_key, event_type, payload, transfer_id, attempts
      FROM integration_outbox
      WHERE status IN ('pending', 'failed')
        AND attempts < $1
        AND available_at <= NOW()
      ORDER BY created_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
      `,
      [RETRY_LIMIT]
    );
    const event = result.rows[0];
    if (!event) {
      await client.query("COMMIT");
      return null;
    }

    await client.query(
      `
      UPDATE integration_outbox
      SET status = 'processing',
          attempts = attempts + 1,
          locked_at = NOW()
      WHERE outbox_id = $1
      `,
      [event.outbox_id]
    );
    await client.query("COMMIT");
    return event;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function processEvent(event) {
  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  const webhookSecret = process.env.N8N_WEBHOOK_SECRET;
  if (!webhookUrl || !webhookSecret) return false;

  try {
    const response = await axios.post(webhookUrl, event.payload, {
      timeout: 10000,
      headers: {
        Authorization: `Bearer ${webhookSecret}`,
        "Idempotency-Key": event.idempotency_key,
      },
    });
    const accepted =
      response.status >= 200 &&
      response.status < 300 &&
      response.data?.accepted !== false;
    if (!accepted) {
      throw new Error("n8n did not accept the delivery event");
    }

    await pool.query(
      `
      UPDATE integration_outbox
      SET status = 'sent',
          sent_at = NOW(),
          locked_at = NULL,
          last_error = NULL,
          payload = payload - 'driver_phone' - 'contact_phone'
      WHERE outbox_id = $1
      `,
      [event.outbox_id]
    );
    await pool.query(
      `
      UPDATE transfer_delivery
      SET driver_phone = NULL, updated_at = NOW()
      WHERE transfer_id = $1
      `,
      [event.transfer_id]
    );
    return true;
  } catch (error) {
    const nextAttempt = Number(event.attempts) + 1;
    const terminal = nextAttempt >= RETRY_LIMIT;
    const delaySeconds = Math.min(60 * 2 ** (nextAttempt - 1), 3600);
    await pool.query(
      `
      UPDATE integration_outbox
      SET status = $2,
          locked_at = NULL,
          available_at = NOW() + ($3 * INTERVAL '1 second'),
          last_error = $4
      WHERE outbox_id = $1
      `,
      [
        event.outbox_id,
        terminal ? "failed" : "pending",
        delaySeconds,
        error.response?.status
          ? `n8n returned HTTP ${error.response.status}`
          : "Could not deliver the event to n8n",
      ]
    );
    if (terminal) {
      await pool.query(
        `
        UPDATE transfer_delivery
        SET notification_status = 'failed',
            last_error = $2,
            updated_at = NOW()
        WHERE transfer_id = $1
        `,
        [event.transfer_id, "Notification delivery failed after retries"]
      );
    }
    return true;
  }
}

export function startIntegrationOutboxWorker() {
  let busy = false;
  const processPending = async () => {
    if (
      busy ||
      !process.env.N8N_WEBHOOK_URL ||
      !process.env.N8N_WEBHOOK_SECRET
    ) {
      return;
    }

    busy = true;
    try {
      while (true) {
        const event = await claimNextEvent();
        if (!event) break;
        const attempted = await processEvent(event);
        if (!attempted) break;
      }
    } catch (error) {
      console.error("Integration outbox worker error:", error.message);
    } finally {
      busy = false;
    }
  };

  processPending();
  const intervalId = setInterval(processPending, 5000);
  intervalId.unref();
}
