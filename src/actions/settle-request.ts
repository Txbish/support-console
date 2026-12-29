import { eq } from "drizzle-orm";
import type { Tx } from "@/db/create-db";
import { lockRequest } from "@/db/locks";
import { actions, agentRuns, supportRequests } from "@/db/schema";
import { deriveRequestStatus, type RequestStatus } from "@/domain/request-status";

interface Settlement {
  now: Date;
  reviewerId?: string;
  note?: string | null;
  /** A reviewer decided the customer still needs something. */
  needsFollowUp?: boolean;
}

export const finishedAt = (status: RequestStatus, now: Date) =>
  status === "RESOLVED" || status === "CLOSED" ? now : null;

/**
 * Updates a request after one of its actions or its run settles.
 *
 * Call it after writing that change. The request lock then means that when two
 * actions settle together, whichever comes second sees the first one's result.
 */
export async function settleRequest(tx: Tx, requestId: string, settlement: Settlement) {
  const request = await lockRequest(tx, requestId);
  // Only a person can move a request on from follow-up or reopen it.
  if (request?.status !== "OPEN") return;

  const requestActions = await tx
    .select()
    .from(actions)
    .where(eq(actions.requestId, requestId));
  const runs = await tx
    .select({ status: agentRuns.status, answeredAt: agentRuns.answeredAt })
    .from(agentRuns)
    .where(eq(agentRuns.requestId, requestId));
  const isRunActive = runs.some((run) => run.status === "PROCESSING");
  const isAnswered = runs.some((run) => run.answeredAt !== null);

  const status = settlement.needsFollowUp
    ? "FOLLOW_UP"
    : deriveRequestStatus(requestActions, isRunActive, isAnswered);
  if (status === "OPEN") return;

  // If a run finishes after its action was reviewed, credit that review.
  const lastReview = requestActions
    .filter((action) => action.reviewedAt)
    .sort((a, b) => Number(b.reviewedAt) - Number(a.reviewedAt))
    .at(0);

  await tx
    .update(supportRequests)
    .set({
      status,
      finishedAt: finishedAt(status, settlement.now),
      handledBy: settlement.reviewerId ?? lastReview?.reviewedBy,
      outcomeNote: settlement.reviewerId ? settlement.note : lastReview?.reviewNote,
    })
    .where(eq(supportRequests.id, requestId));
}
