import { createDb } from "@/db/create-db";
import { readDatabaseUrl } from "@/db/env";
import { resetWithSamples } from "@/demo/samples";
import { loadLocalEnv } from "./load-env";

async function main() {
  loadLocalEnv();
  const { db, pool } = createDb(readDatabaseUrl("DATABASE_URL_DIRECT"), 1);
  try {
    await resetWithSamples(db);
    console.info("Demo data reset, with sample requests.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Resetting with samples failed:", error);
  process.exitCode = 1;
});
