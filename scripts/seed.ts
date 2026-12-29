import { createDb } from "@/db/create-db";
import { readDatabaseUrl } from "@/db/env";
import { resetDemoData } from "@/db/seed";
import { loadLocalEnv } from "./load-env";

async function main() {
  loadLocalEnv();
  const { db, pool } = createDb(readDatabaseUrl("DATABASE_URL_DIRECT"), 1);
  try {
    await resetDemoData(db);
    console.info("Demo data reset.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Seeding failed:", error);
  process.exitCode = 1;
});
