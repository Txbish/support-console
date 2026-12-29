import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/** alwaysdata allows 50 connections per user, shared by every server instance. */
const MAX_CONNECTIONS = 5;
const CONNECTION_TIMEOUT_MS = 10_000;
const IDLE_TIMEOUT_MS = 10_000;

export function createDb(connectionString: string, max = MAX_CONNECTIONS) {
  const pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
  });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on("error", (error) => {
    console.error("Idle database connection failed:", error.message);
  });
  return { db: drizzle(pool, { schema }), pool };
}

export type Db = ReturnType<typeof createDb>["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
