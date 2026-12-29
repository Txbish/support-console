import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, escapeIdentifier } from "pg";
import { createDb } from "@/db/create-db";
import { testDatabaseUrl } from "./test-db";

async function recreateDatabase(url: URL) {
  const name = decodeURIComponent(url.pathname.slice(1));
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${escapeIdentifier(name)} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${escapeIdentifier(name)}`);
  } finally {
    await client.end();
  }
}

/** Rebuilds the test database from migrations, so tests cover the real schema. */
export default async function setup() {
  const url = testDatabaseUrl();
  await recreateDatabase(url);
  const { db, pool } = createDb(url.toString(), 1);
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
  } finally {
    await pool.end();
  }
}
