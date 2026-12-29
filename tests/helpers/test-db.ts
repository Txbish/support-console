import { createDb } from "@/db/create-db";
import { readDatabaseUrl } from "@/db/env";
import { loadLocalEnv } from "../../scripts/load-env";

/** Tests wipe their database, so refuse anything not clearly meant for them. */
export function testDatabaseUrl(): URL {
  loadLocalEnv();
  const url = new URL(readDatabaseUrl("TEST_DATABASE_URL"));
  if (!url.pathname.endsWith("_test")) {
    throw new Error('TEST_DATABASE_URL must name a database ending in "_test".');
  }
  return url;
}

/** Enough connections that concurrent transactions really do overlap. */
const TEST_CONNECTIONS = 25;

export const createTestDb = () =>
  createDb(testDatabaseUrl().toString(), TEST_CONNECTIONS);
