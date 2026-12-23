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

    const demoAdmins = [
      {
        username: "admin_up",
        password: "Admin@UP1",
        role: "STATE_ADMIN",
        assignedState: "Uttar Pradesh",
        assignedDistrict: null,
      },
      {
        username: "admin_rj",
        password: "Admin@RJ1",
        role: "STATE_ADMIN",
        assignedState: "Rajasthan",
        assignedDistrict: null,
      },
      {
        username: "admin_allahabad",
        password: "Admin@ALD1",
        role: "DISTRICT_ADMIN",
        assignedState: "Uttar Pradesh",
        assignedDistrict: "Allahabad",
      },
    ];

    for (const admin of demoAdmins) {
      const passwordHash = await bcrypt.hash(admin.password, 10);
      await pool.query(
        `
        INSERT INTO app_user (
          phc_id, username, password_hash, role, is_active,
          assigned_state, assigned_district
        )
        VALUES (NULL, $1, $2, $3, TRUE, $4, $5)
        ON CONFLICT (username) DO UPDATE
        SET phc_id = NULL,
            password_hash = EXCLUDED.password_hash,
            role = EXCLUDED.role,
            is_active = TRUE,
            assigned_state = EXCLUDED.assigned_state,
            assigned_district = EXCLUDED.assigned_district
        `,
        [
          admin.username,
          passwordHash,
          admin.role,
          admin.assignedState,
          admin.assignedDistrict,
        ]
      );
    }

    console.log(
      `Configured ${updatedCount} active PHC accounts with synthetic demo passwords (pattern: Demo@<3-digit PHC number>, e.g. phc001 / Demo@001).`
    );
    console.log(
      `Configured ${demoAdmins.length} synthetic administrator demo accounts (admin_up, admin_rj, admin_allahabad).`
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
