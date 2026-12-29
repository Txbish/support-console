import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db/create-db";
import { lockRequest } from "@/db/locks";
import { actions, agentRuns, supportRequests } from "@/db/schema";
import { failure, type Failure } from "@/domain/codes";
import { CUSTOMER_ASKED_CATEGORY } from "@/domain/proposal";
import { lockActiveRun, type RunContext } from "./run-fence";

/** Records the agent's claim that this request only needed an answer. */
export async function recordAnswer(db: Db, context: RunContext): Promise<{ ok: true } | Failure> {
  return db.transaction(async (tx) => {
    if (!(await lockActiveRun(tx, context))) return failure("AGENT_RUN_EXPIRED");
    await tx
      .update(agentRuns)
      .set({ answeredAt: sql`clock_timestamp()` })
      .where(eq(agentRuns.id, context.runId));
    return { ok: true };
  });
}

/**
 * Reopens an answered request for a person. The agent decides what counts as a
 * question, so this is the customer's way out when it got that wrong.
 */
export async function askForPerson(
  db: Db,
  { customerId, requestId }: { customerId: string; requestId: string },
): Promise<{ ok: true } | Failure> {
  return db.transaction(async (tx) => {
    const request = await lockRequest(tx, requestId);
    // Someone else's request looks exactly like a missing one.
    if (request?.customerId !== customerId) return failure("REQUEST_NOT_FOUND");

    const existing = await tx
      .select({ category: actions.category })
      .from(actions)
      .where(eq(actions.requestId, requestId));
    // A second click, or a retry after a lost reply.
    if (existing.some(({ category }) => category === CUSTOMER_ASKED_CATEGORY)) return { ok: true };

    const answered = await tx.$count(
      agentRuns,
      and(eq(agentRuns.requestId, requestId), isNotNull(agentRuns.answeredAt)),
    );
    if (request.status !== "RESOLVED" || existing.length > 0 || answered === 0) {
      return failure("REQUEST_ALREADY_HANDLED");
    }

    await tx.insert(actions).values({
      requestId,
      type: "HANDOFF",
      category: CUSTOMER_ASKED_CATEGORY,
      explanation: "Written by the system: the agent answered this itself, but the customer still needs help.",
      decision: "ESCALATE",
    });
    await tx
      .update(supportRequests)
      .set({ status: "OPEN", finishedAt: null })
      .where(eq(supportRequests.id, requestId));
    return { ok: true };
  });
}
