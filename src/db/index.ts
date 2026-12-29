import { createDb, type Db } from "./create-db";
import { readDatabaseUrl } from "./env";

// Kept on globalThis so hot reloads in development reuse one pool.
const globalForDb = globalThis as typeof globalThis & { supportDb?: Db };

/** Created on first use, so builds don't need a database. */
export function getDb(): Db {
  globalForDb.supportDb ??= createDb(readDatabaseUrl("DATABASE_URL")).db;
  return globalForDb.supportDb;
}
