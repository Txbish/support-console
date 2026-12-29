import type { Pool } from "pg";
import type { RunContext } from "@/actions/run-fence";
import { proposeAction } from "@/actions/propose";
import type { Db } from "@/db/create-db";
import { CUSTOMERS } from "@/db/seed-data";
import type { Proposal } from "@/domain/proposal";

type CustomerKey = keyof typeof CUSTOMERS;

export const refund = (orderId: number, amountPence: number, extra = {}): Proposal => ({
  type: "REFUND",
  orderId,
  amountPence,
  category: "CHANGED_MIND",
  explanation: "test",
  isUnsure: false,
  ...extra,
});

export const cancellation = (orderId: number, extra = {}): Proposal => ({
  type: "CANCELLATION",
  orderId,
  explanation: "test",
  isUnsure: false,
  ...extra,
});

/** A new support request with an agent run in progress. */
export async function startRun(pool: Pool, customer: CustomerKey): Promise<RunContext> {
  const customerId = CUSTOMERS[customer].id;
  const request = await pool.query(
    "INSERT INTO support_requests (customer_id, message) VALUES ($1, 'help') RETURNING id",
    [customerId],
  );
  const requestId: string = request.rows[0].id;
  const run = await pool.query(
    `INSERT INTO agent_runs (request_id, model, lease_expires_at)
     VALUES ($1, 'test', now() + interval '1 minute') RETURNING id, attempt`,
    [requestId],
  );
  return { customerId, requestId, runId: run.rows[0].id, attempt: run.rows[0].attempt };
}

export async function completeRun(pool: Pool, context: RunContext) {
  await pool.query(
    "UPDATE agent_runs SET status = 'COMPLETED', finished_at = now() WHERE id = $1",
    [context.runId],
  );
}

/** Proposes something that must escalate, and finishes the run. */
export async function escalate(
  db: Db,
  pool: Pool,
  customer: CustomerKey,
  proposal: Proposal,
) {
  const context = await startRun(pool, customer);
  const result = await proposeAction(db, context, proposal);
  if (!result.ok || result.decision !== "ESCALATE") {
    throw new Error(`Expected an escalation, got ${JSON.stringify(result)}`);
  }
  await completeRun(pool, context);
  return { actionId: result.actionId, requestId: context.requestId };
}

export async function readRow(
  pool: Pool,
  table: "orders" | "actions" | "support_requests",
  id: string | number,
) {
  const { rows } = await pool.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  return rows[0];
}

export async function countRefunds(pool: Pool, orderId: number): Promise<number> {
  const { rows } = await pool.query(
    "SELECT count(*)::int AS count FROM refunds WHERE order_id = $1",
    [orderId],
  );
  return rows[0].count;
}

export const times = <T>(count: number, make: (index: number) => Promise<T>) =>
  Promise.all(Array.from({ length: count }, (_, index) => make(index)));

export const shipOrder = (pool: Pool, orderId: number) =>
  pool.query("UPDATE orders SET status = 'SHIPPED', shipped_at = now() WHERE id = $1", [orderId]);

/** Waits until this many transactions are stuck behind a lock. */
export async function waitForBlocked(pool: Pool, expected: number): Promise<void> {
  const deadline = Date.now() + 2000;
  let blocked = 0;
  while (Date.now() < deadline) {
    const { rows } = await pool.query(
      `SELECT count(*)::int AS blocked FROM pg_stat_activity
       WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    blocked = rows[0].blocked;
    if (blocked === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Expected ${expected} blocked transactions, saw ${blocked}`);
}

/** Runs `statement`, starts `work` while it is uncommitted, then commits. */
export async function whileUncommitted<T>(
  pool: Pool,
  statement: string,
  params: unknown[],
  blockedCount: number,
  work: () => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(statement, params);
    const pending = work();
    // Observed below; this only avoids an unhandled rejection if we throw first.
    pending.catch(() => undefined);
    await waitForBlocked(pool, blockedCount);
    await client.query("COMMIT");
    return await pending;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
