import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { pool } from "../models/db.js";

dotenv.config();

function demoPasswordForPhc(phcId) {
  const digits = String(phcId).replace(/\D/g, "").padStart(3, "0");
  return `Demo@${digits}`;
}

async function main() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEMO_PASSWORDS !== "true"
  ) {
    console.error(
      "Refusing to set easy demo passwords when NODE_ENV=production. Set ALLOW_DEMO_PASSWORDS=true only for a synthetic demo database."
    );
    process.exitCode = 1;
    await pool.end();
    return;
  }

  try {
    const result = await pool.query(`
      SELECT phc_id, name
      FROM phc
      WHERE is_active = TRUE
      ORDER BY phc_id
    `);

    if (result.rows.length === 0) {
      console.log("No active PHCs found.");
      return;
    }

    let updatedCount = 0;
    for (const phc of result.rows) {
      const username = phc.phc_id.toLowerCase();
      const password = demoPasswordForPhc(phc.phc_id);
      const passwordHash = await bcrypt.hash(password, 10);

      await pool.query(
        `
        INSERT INTO app_user (phc_id, username, password_hash, role, is_active)
        VALUES ($1, $2, $3, 'PHC', TRUE)
        ON CONFLICT (username) DO UPDATE
        SET phc_id = EXCLUDED.phc_id,
            password_hash = EXCLUDED.password_hash,
            role = 'PHC',
            is_active = TRUE
        `,
        [phc.phc_id, username, passwordHash]
      );
      updatedCount += 1;
    }

    console.log(
      `Configured ${updatedCount} active PHC accounts with synthetic demo passwords (pattern: Demo@<3-digit PHC number>, e.g. phc001 / Demo@001).`
    );
    console.log("See DEMO_CREDENTIALS.md in the repository root for the full list.");
  } catch (error) {
    console.error("Failed to configure demo passwords:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
