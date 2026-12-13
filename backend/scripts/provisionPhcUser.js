import crypto from "crypto";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import fs from "fs/promises";
import { pool } from "../models/db.js";

dotenv.config();

function generatePassword() {
  return crypto.randomBytes(12).toString("base64url");
}

async function main() {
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

    const credentials = [];

    for (const phc of result.rows) {
      const username = phc.phc_id.toLowerCase();
      const password = generatePassword();

      const passwordHash = await bcrypt.hash(
        password,
        12
      );

      await pool.query(
        `
        INSERT INTO app_user (
          phc_id,
          username,
          password_hash,
          role
        )
        VALUES ($1, $2, $3, 'PHC')
        ON CONFLICT (username)
        DO UPDATE SET
          phc_id = EXCLUDED.phc_id,
          password_hash = EXCLUDED.password_hash,
          is_active = TRUE
        `,
        [
          phc.phc_id,
          username,
          passwordHash,
        ]
      );

      credentials.push({
        phcId: phc.phc_id,
        name: phc.name,
        username,
        password,
      });
    }

    const markdown = [
      "# PHC Login Credentials",
      "",
      "> Generated locally by `backend/scripts/provisionPhcUser.js`. Treat this file as sensitive and do not commit or share it.",
      "",
      "| PHC ID | PHC name | Username | Password |",
      "| --- | --- | --- | --- |",
      ...credentials.map(
        ({ phcId, name, username, password }) =>
          `| ${phcId} | ${name.replace(/\|/g, "\\|")} | \`${username}\` | \`${password}\` |`
      ),
      "",
    ].join("\n");

    await fs.writeFile("PHC_CREDENTIALS.md", markdown, "utf8");
    console.log(`Provisioned ${credentials.length} PHC accounts.`);
    console.log("Credentials written to backend/PHC_CREDENTIALS.md");
  } catch (error) {
    console.error(
      "Provisioning failed:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
