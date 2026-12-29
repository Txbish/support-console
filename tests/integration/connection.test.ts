import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { lockOrder } from "@/db/locks";
import { resetDemoData } from "@/db/seed";
import { CUSTOMERS } from "@/db/seed-data";
import { createTestDb } from "../helpers/test-db";

const { db, pool } = createTestDb();
beforeEach(() => resetDemoData(db));
afterAll(() => pool.end());

it("limits how long a transaction can sit idle", async () => {
  const { rows } = await pool.query("SHOW idle_in_transaction_session_timeout");
  expect(rows[0].idle_in_transaction_session_timeout).toBe("15s");
});

it("frees the order when a worker freezes mid-transaction", async () => {
  const frozen = db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL idle_in_transaction_session_timeout = '100ms'`);
    await lockOrder(tx, 1043, CUSTOMERS.maria.id);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await tx.execute(sql`SELECT 1`);
  });
  await expect(frozen).rejects.toThrow();

  const order = await db.transaction((tx) => lockOrder(tx, 1043, CUSTOMERS.maria.id));
  expect(order?.id).toBe(1043);
});
