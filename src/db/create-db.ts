import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/** alwaysdata allows 50 connections per user, shared by every server instance. */
const MAX_CONNECTIONS = 5;
const CONNECTION_TIMEOUT_MS = 10_000;
const IDLE_TIMEOUT_MS = 10_000;
/** Frees row locks if a server freezes partway through a transaction. */
const IDLE_IN_TRANSACTION_TIMEOUT_MS = 15_000;

const logConnectionError = (error: Error) =>
  console.error("Database connection failed:", error.message);

export function createDb(connectionString: string, max = MAX_CONNECTIONS) {
  const pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
  });
  // Without listeners, a dropped connection would crash the process. The pool
  // only covers idle connections, so ones in use need their own.
  pool.on("error", logConnectionError);
  pool.on("connect", (client) => client.on("error", logConnectionError));
  return { db: drizzle(pool, { schema }), pool };
}

export type Db = ReturnType<typeof createDb>["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
