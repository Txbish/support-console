import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "@/db/create-db";
import { readDatabaseUrl } from "@/db/env";
import { loadLocalEnv } from "./load-env";

async function main() {
  loadLocalEnv();
  const { db, pool } = createDb(readDatabaseUrl("DATABASE_URL_DIRECT"), 1);
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
    console.info("Migrations applied.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exitCode = 1;
});
