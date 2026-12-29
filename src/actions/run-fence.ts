import { and, eq, gt, sql } from "drizzle-orm";
import type { Tx } from "@/db/create-db";
import { agentRuns, supportRequests } from "@/db/schema";

export interface RunContext {
  customerId: string;
  requestId: string;
  runId: string;
  /** The fencing token this worker was given when it started. */
  attempt: number;
}

/**
 * Locks the run and confirms this worker still owns it. It must share a
 * transaction with the write it protects: the lock stops recovery from
 * invalidating the attempt between this check and the commit.
 */
export async function lockActiveRun(tx: Tx, context: RunContext): Promise<boolean> {
  const rows = await tx
    .select({ id: agentRuns.id })
    .from(agentRuns)
    .innerJoin(supportRequests, eq(supportRequests.id, agentRuns.requestId))
    .where(
      and(
        eq(agentRuns.id, context.runId),
        eq(agentRuns.requestId, context.requestId),
        eq(supportRequests.customerId, context.customerId),
        eq(agentRuns.attempt, context.attempt),
        eq(agentRuns.status, "PROCESSING"),
        // now() is fixed at transaction start, before any wait for a lock.
        gt(agentRuns.leaseExpiresAt, sql`clock_timestamp()`),
      ),
    )
    .for("update", { of: agentRuns });
  return rows.length === 1;
}
