import type { Pool } from "pg";
import { createRun } from "@/agent/run-lifecycle";
import { runAgent, type AgentJob } from "@/agent/run-agent";
import type { AgentModel } from "@/agent/model";
import type { Db } from "@/db/create-db";
import { CUSTOMERS } from "@/db/seed-data";

/** Submits a message and runs the agent to the end, then reads back what was stored. */
export async function handle(
  db: Db,
  pool: Pool,
  customer: keyof typeof CUSTOMERS,
  message: string,
  model: AgentModel,
  limits?: AgentJob["limits"],
) {
  const context = await createRun(db, {
    customerId: CUSTOMERS[customer].id,
    message,
    model: model.modelId,
  });
  await runAgent({ db, model, context, message, limits });
  return { context, ...(await readOutcome(pool, context.requestId)) };
}

export async function readOutcome(pool: Pool, requestId: string) {
  const query = async (sql: string) => (await pool.query(sql, [requestId])).rows;
  const [request] = await query("SELECT * FROM support_requests WHERE id = $1");
  const [run] = await query("SELECT * FROM agent_runs WHERE request_id = $1");
  const actions = await query("SELECT * FROM actions WHERE request_id = $1 ORDER BY created_at");
  const trace = await query(
    `SELECT t.* FROM tool_calls t JOIN agent_runs r ON r.id = t.run_id
     WHERE r.request_id = $1 ORDER BY t.sequence`,
  );
  return { request, run, actions, trace };
}

export const expireLease = (pool: Pool, runId: string) =>
  pool.query("UPDATE agent_runs SET lease_expires_at = now() - interval '1 second' WHERE id = $1", [
    runId,
  ]);

export const countAllRefunds = async (pool: Pool): Promise<number> =>
  (await pool.query("SELECT count(*)::int AS count FROM refunds")).rows[0].count;
