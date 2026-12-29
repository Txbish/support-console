import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { lockActiveRun, type RunContext } from "@/actions/run-fence";
import { settleRequest } from "@/actions/settle-request";
import type { Db, Tx } from "@/db/create-db";
import { actions, agentRuns, supportRequests } from "@/db/schema";
import type { ErrorCode } from "@/domain/codes";
import { describeError } from "@/domain/describe-error";
import { AGENT_STOPPED_CATEGORY } from "@/domain/proposal";
import { AGENT } from "./config";

// Always the database's clock: servers may disagree about the time.
const leaseEnd = () => sql`clock_timestamp() + make_interval(secs => ${AGENT.leaseSeconds})`;
const leaseHasExpired = () => lte(agentRuns.leaseExpiresAt, sql`clock_timestamp()`);

/**
 * Saves the request and its run together. The lease starts now, so if the
 * worker never starts, recovery still finds the run.
 */
export async function createRun(
  db: Db | Tx,
  request: { customerId: string; message: string; model: string },
): Promise<RunContext> {
  const { customerId, message, model } = request;
  return db.transaction(async (tx) => {
    const [{ requestId }] = await tx
      .insert(supportRequests)
      .values({ customerId, message })
      .returning({ requestId: supportRequests.id });
    const [run] = await tx
      .insert(agentRuns)
      .values({ requestId, model, leaseExpiresAt: leaseEnd() })
      .returning({ runId: agentRuns.id, attempt: agentRuns.attempt });
    return { customerId, requestId, ...run };
  });
}

/** Returns false once the lease is lost. An expired lease is never revived. */
export async function renewLease(db: Db, context: RunContext): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await lockActiveRun(tx, context))) return false;
    await tx
      .update(agentRuns)
      .set({ heartbeatAt: sql`clock_timestamp()`, leaseExpiresAt: leaseEnd() })
      .where(eq(agentRuns.id, context.runId));
    return true;
  });
}

export type RunResult = { ok: true; response: string | null } | { ok: false; code: ErrorCode };

/** Ends a run and settles its request. Returns false if recovery got there first. */
export async function finishRun(db: Db, context: RunContext, result: RunResult): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await lockActiveRun(tx, context))) return false;
    const now = new Date();
    await ensureOutcome(tx, context, result);
    await tx
      .update(agentRuns)
      .set({
        status: result.ok ? "COMPLETED" : "FAILED",
        finalResponse: result.ok ? result.response : null,
        errorCode: result.ok ? null : result.code,
        finishedAt: now,
      })
      .where(eq(agentRuns.id, context.runId));
    await settleRequest(tx, context.requestId, { now });
    return true;
  });
}

/** Saying it answered isn't enough: the customer must also have a reply to read. */
async function hasAnswered(tx: Tx, runId: string, response: string | null): Promise<boolean> {
  if (response === null) return false;
  return (await tx.$count(agentRuns, and(eq(agentRuns.id, runId), isNotNull(agentRuns.answeredAt)))) > 0;
}

/**
 * Makes sure a person sees any request the agent didn't deal with.
 *
 * A clean run needs a handoff only if it did nothing and didn't answer. A failed
 * run always needs one, whatever it did first: there may have been more left to do.
 */
async function ensureOutcome(
  tx: Tx,
  run: { requestId: string; runId: string },
  result: RunResult,
) {
  const failedWith = result.ok ? null : result.code;
  const didSomething = (await tx.$count(actions, eq(actions.requestId, run.requestId))) > 0;
  if (result.ok && (didSomething || (await hasAnswered(tx, run.runId, result.response)))) return;

  await tx.insert(actions).values({
    requestId: run.requestId,
    runId: run.runId,
    type: "HANDOFF",
    category: AGENT_STOPPED_CATEGORY,
    explanation: failedWith
      ? `Written by the system: the agent stopped before finishing (${failedWith}). Check its tool calls for anything it already did.`
      : "Written by the system: the agent finished without answering, proposing an action or asking for help.",
    decision: "ESCALATE",
  });
}

/** Hands one dead run to a human, unless it was renewed, finished or taken meanwhile. */
async function recoverRun(db: Db, runId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select({ requestId: agentRuns.requestId, attempt: agentRuns.attempt })
      .from(agentRuns)
      .where(and(eq(agentRuns.id, runId), eq(agentRuns.status, "PROCESSING"), leaseHasExpired()))
      .for("update", { skipLocked: true });
    if (!run) return false;

    const now = new Date();
    await ensureOutcome(tx, { requestId: run.requestId, runId }, { ok: false, code: "AGENT_RUN_EXPIRED" });
    await tx
      .update(agentRuns)
      .set({
        status: "EXPIRED",
        // Invalidates the old worker's fencing token.
        attempt: run.attempt + 1,
        errorCode: "AGENT_RUN_EXPIRED",
        finishedAt: now,
      })
      .where(eq(agentRuns.id, runId));
    await settleRequest(tx, run.requestId, { now });
    return true;
  });
}

/** Safe to call at any time, including twice at once. One bad run can't block the rest. */
export async function recoverExpiredRuns(db: Db) {
  const expired = await db
    .select({ id: agentRuns.id })
    .from(agentRuns)
    .where(and(eq(agentRuns.status, "PROCESSING"), leaseHasExpired()))
    .orderBy(agentRuns.leaseExpiresAt)
    .limit(AGENT.recoveryBatchSize);

  let recovered = 0;
  let failed = 0;
  for (const { id } of expired) {
    try {
      if (await recoverRun(db, id)) recovered += 1;
    } catch (error) {
      failed += 1;
      console.error("Could not recover an agent run.", { runId: id, error: describeError(error) });
    }
  }
  return { recovered, failed };
}
