// Run any .sql file against DATABASE_URL (use this when psql is not installed).
//   cd backend
//   node runSql.cjs ../db/lead_time_migration.sql
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: node runSql.cjs <path-to-file.sql>");
    process.exit(1);
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL });

  try {
    await client.connect();
    await client.query(fs.readFileSync(path.resolve(file), "utf8"));
    console.log(`OK: ran ${file}`);
  } catch (error) {
    console.error("FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();