import { testDatabaseUrl } from "../helpers/test-db";

/** Parallel runs each need their own E2E_PORT and TEST_DATABASE_URL. */
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);

/** Its own database, so these can't collide with `npm test`. Still ends in "_test". */
function e2eDatabaseUrl(): string {
  const url = testDatabaseUrl();
  url.pathname = url.pathname.replace(/_test$/, "_e2e_test");
  return url.toString();
}

export const E2E_DATABASE_URL = e2eDatabaseUrl();
