import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "@/db/create-db";
import { guardDuplicateRefund } from "@/db/duplicate-refund";
import { lockAction, lockCustomer, lockOrder, lockRequest } from "@/db/locks";
import { actions, agentRuns, requestUpdates, supportRequests } from "@/db/schema";
import { failure, type Failure } from "@/domain/codes";
import { checkGuardrails } from "@/domain/policy";
import { executeAction, type ExecutableAction } from "./execute";
import { finishedAt, settleRequest } from "./settle-request";

export type ReviewResult = { ok: true } | Failure;

interface Approval {
  actionId: string;
  reviewerId: string;
  /** The order version the reviewer was looking at. */
  expectedOrderVersion: number;
  note?: string;
}

interface Rejection {
  actionId: string;
  reviewerId: string;
  note: string;
  outcome: "CLOSE" | "FOLLOW_UP";
}

interface RequestResolution {
  requestId: string;
  reviewerId: string;
  note: string;
  /** The status the reviewer was looking at. */
  expectedStatus: "OPEN" | "FOLLOW_UP";
  outcome: "RESOLVED" | "CLOSED" | "FOLLOW_UP";
}

/** Finds what to lock. None of these columns ever change, so no lock is needed. */
async function findEscalation(tx: Tx, actionId: string) {
  const [found] = await tx
    .select({
      type: actions.type,
      orderId: actions.orderId,
      amountPence: actions.amountPence,
      customerId: supportRequests.customerId,
    })
    .from(actions)
    .innerJoin(supportRequests, eq(supportRequests.id, actions.requestId))
    .where(and(eq(actions.id, actionId), eq(actions.decision, "ESCALATE")));
  if (!found || found.type === "HANDOFF") return undefined;
  if (found.orderId === null || found.amountPence === null) return undefined;

  const executable: ExecutableAction = {
    id: actionId,
    type: found.type,
    amountPence: found.amountPence,
  };
  return { orderId: found.orderId, customerId: found.customerId, executable };
}

export async function approveEscalation(
  db: Db,
  approval: Approval,
  now = new Date(),
): Promise<ReviewResult> {
  return guardDuplicateRefund(() =>
    db.transaction((tx) => approveAndExecute(tx, approval, now)),
  );
}

async function approveAndExecute(
  tx: Tx,
  approval: Approval,
  now: Date,
): Promise<ReviewResult> {
  const escalation = await findEscalation(tx, approval.actionId);
  if (!escalation) return failure("ESCALATION_NOT_FOUND");

  await lockCustomer(tx, escalation.customerId);
  const order = await lockOrder(tx, escalation.orderId, escalation.customerId);
  const action = await lockAction(tx, approval.actionId);
  if (!order) return failure("ORDER_NOT_FOUND");

  // Status comes first: the winning approval also changes the order version,
  // and the second reviewer should hear "already handled", not "order changed".
  if (action.reviewStatus !== "PENDING") return failure("ESCALATION_ALREADY_HANDLED");

  const reviewed = {
    reviewStatus: "APPROVED" as const,
    reviewedBy: approval.reviewerId,
    reviewedAt: now,
    reviewNote: approval.note,
  };
  const settlement = { now, reviewerId: approval.reviewerId, note: approval.note };

  const blockedBy = checkGuardrails(order, escalation.executable);
  if (blockedBy) {
    await tx
      .update(actions)
      .set({ ...reviewed, executionStatus: "BLOCKED", errorCode: blockedBy })
      .where(eq(actions.id, action.id));
    await settleRequest(tx, action.requestId, settlement);
    return failure(blockedBy);
  }

  if (order.version !== approval.expectedOrderVersion) return failure("STALE_ORDER_VERSION");

  await tx
    .update(actions)
    .set({ ...reviewed, executionStatus: "EXECUTED", executedAt: now })
    .where(eq(actions.id, action.id));
  await executeAction(tx, order, escalation.executable, now);
  await settleRequest(tx, action.requestId, settlement);
  return { ok: true };
}

/** Rejects the action. The customer's request closes or stays open, as chosen. */
export async function rejectEscalation(
  db: Db,
  rejection: Rejection,
  now = new Date(),
): Promise<ReviewResult> {
  return db.transaction(async (tx) => {
    const action = await lockAction(tx, rejection.actionId);
    if (!action?.reviewStatus) return failure("ESCALATION_NOT_FOUND");
    if (action.reviewStatus !== "PENDING") return failure("ESCALATION_ALREADY_HANDLED");

    await tx
      .update(actions)
      .set({
        reviewStatus: "REJECTED",
        reviewedBy: rejection.reviewerId,
        reviewedAt: now,
        reviewNote: rejection.note,
      })
      .where(eq(actions.id, action.id));
    await settleRequest(tx, action.requestId, {
      now,
      reviewerId: rejection.reviewerId,
      note: rejection.note,
      needsFollowUp: rejection.outcome === "FOLLOW_UP",
    });
    return { ok: true };
  });
}

/** Settles handoffs and follow-ups, which have no action left to approve. */
export async function resolveRequest(
  db: Db,
  resolution: RequestResolution,
  now = new Date(),
): Promise<ReviewResult> {
  return db.transaction(async (tx) => {
    const request = await lockRequest(tx, resolution.requestId);
    if (!request) return failure("REQUEST_NOT_FOUND");
    // Repeating the current status would only overwrite someone else's note.
    if (request.status !== resolution.expectedStatus || request.status === resolution.outcome) {
      return failure("REQUEST_ALREADY_HANDLED");
    }
    if (await isAwaitingDecision(tx, request.id)) return failure("REQUEST_AWAITING_DECISION");

    await tx
      .update(supportRequests)
      .set({
        status: resolution.outcome,
        finishedAt: finishedAt(resolution.outcome, now),
        handledBy: resolution.reviewerId,
        outcomeNote: resolution.note,
      })
      .where(eq(supportRequests.id, request.id));
    // `outcomeNote` only holds the latest one.
    await tx.insert(requestUpdates).values({
      requestId: request.id,
      reviewerId: resolution.reviewerId,
      status: resolution.outcome,
      note: resolution.note,
      createdAt: now,
    });
    return { ok: true };
  });
}

/** The agent is still working, or an escalation still needs approve or reject. */
async function isAwaitingDecision(tx: Tx, requestId: string): Promise<boolean> {
  const pending = await tx.$count(
    actions,
    and(eq(actions.requestId, requestId), eq(actions.reviewStatus, "PENDING")),
  );
  const active = await tx.$count(
    agentRuns,
    and(eq(agentRuns.requestId, requestId), eq(agentRuns.status, "PROCESSING")),
  );
  return pending + active > 0;
}
