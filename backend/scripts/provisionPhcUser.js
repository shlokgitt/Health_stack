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

      const insertedUser = await pool.query(
        `
        INSERT INTO app_user (
          phc_id,
          username,
          password_hash,
          role
        )
        VALUES ($1, $2, $3, 'PHC')
        ON CONFLICT (username) DO NOTHING
        RETURNING user_id
        `,
        [
          phc.phc_id,
          username,
          passwordHash,
        ]
      );

      if (insertedUser.rows.length > 0) {
        credentials.push({
          phcId: phc.phc_id,
          name: phc.name,
          username,
          password,
        });
      } else {
        await pool.query(
          `
          UPDATE app_user
          SET phc_id = $1, is_active = TRUE
          WHERE username = $2
          `,
          [phc.phc_id, username]
        );
      }
    }

    if (credentials.length > 0) {
      const credentialsPath = new URL("../PHC_CREDENTIALS.md", import.meta.url);
      const rows = credentials.map(
        ({ phcId, name, username, password }) =>
          `| ${phcId} | ${name.replace(/\|/g, "\\|")} | \`${username}\` | \`${password}\` |`
      );
      let existingCredentials;

      try {
        existingCredentials = await fs.readFile(credentialsPath, "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }

      if (existingCredentials) {
        await fs.appendFile(credentialsPath, `${rows.join("\n")}\n`, "utf8");
      } else {
        const markdown = [
          "# PHC Login Credentials",
          "",
          "> Generated locally by `backend/scripts/provisionPhcUser.js`. Treat this file as sensitive and do not commit or share it.",
          "",
          "| PHC ID | PHC name | Username | Password |",
          "| --- | --- | --- | --- |",
          ...rows,
          "",
        ].join("\n");

        await fs.writeFile(credentialsPath, markdown, "utf8");
      }

      console.log(`Provisioned ${credentials.length} new PHC accounts.`);
      console.log("Credentials written to backend/PHC_CREDENTIALS.md");
    } else {
      console.log("No new accounts were created; existing passwords were preserved.");
    }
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
