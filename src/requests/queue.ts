import { and, asc, desc, eq, exists, inArray, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/create-db";
import { actions, agentRuns, customers, supportRequests } from "@/db/schema";

export const QUEUE_TABS = ["NEEDS_REVIEW", "FOLLOW_UP", "EXECUTED", "REFUSED", "ALL"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];
export const queueTabSchema = z.enum(QUEUE_TABS).default("NEEDS_REVIEW");

const MAX_LISTED = 100;

function tabFilter(db: Db, tab: QueueTab): SQL | undefined {
  const hasAction = (condition: SQL | undefined) =>
    exists(
      db
        .select({ id: actions.id })
        .from(actions)
        .where(and(eq(actions.requestId, supportRequests.id), condition)),
    );
  switch (tab) {
    case "NEEDS_REVIEW":
      // A pending decision counts even in follow-up: rejecting one action with a
      // follow-up must not hide another that is still waiting.
      return or(
        hasAction(eq(actions.reviewStatus, "PENDING")),
        and(eq(supportRequests.status, "OPEN"), hasAction(eq(actions.type, "HANDOFF"))),
      );
    case "FOLLOW_UP":
      return eq(supportRequests.status, "FOLLOW_UP");
    case "EXECUTED":
      return hasAction(eq(actions.executionStatus, "EXECUTED"));
    case "REFUSED":
      return hasAction(eq(actions.decision, "REFUSE"));
    case "ALL":
      return undefined;
  }
}

/** Work waiting for a person comes oldest first. Everything else is newest first. */
const isWorkTab = (tab: QueueTab) => tab === "NEEDS_REVIEW" || tab === "FOLLOW_UP";

export async function listQueue(db: Db, tab: QueueTab) {
  const direction = isWorkTab(tab) ? asc : desc;
  const requests = await db
    .select({
      id: supportRequests.id,
      message: supportRequests.message,
      status: supportRequests.status,
      createdAt: supportRequests.createdAt,
      customerName: customers.name,
    })
    .from(supportRequests)
    .innerJoin(customers, eq(customers.id, supportRequests.customerId))
    .where(tabFilter(db, tab))
    .orderBy(direction(supportRequests.createdAt), direction(supportRequests.id))
    .limit(MAX_LISTED);
  const ids = requests.map((request) => request.id);

  const [requestActions, runs, needsReview, followUp] = await Promise.all([
    db
      .select({
        requestId: actions.requestId,
        id: actions.id,
        type: actions.type,
        category: actions.category,
        orderId: actions.orderId,
        amountPence: actions.amountPence,
        decision: actions.decision,
        riskFlags: actions.riskFlags,
        errorCode: actions.errorCode,
        reviewStatus: actions.reviewStatus,
        executionStatus: actions.executionStatus,
      })
      .from(actions)
      .where(inArray(actions.requestId, ids))
      .orderBy(actions.createdAt),
    db
      .select({ requestId: agentRuns.requestId, status: agentRuns.status })
      .from(agentRuns)
      .where(inArray(agentRuns.requestId, ids)),
    db.$count(supportRequests, tabFilter(db, "NEEDS_REVIEW")),
    db.$count(supportRequests, tabFilter(db, "FOLLOW_UP")),
  ]);

  return {
    tab,
    counts: { needsReview, followUp },
    requests: requests.map((request) => ({
      ...request,
      runStatus: runs.find((run) => run.requestId === request.id)?.status ?? null,
      actions: requestActions.filter((action) => action.requestId === request.id),
    })),
  };
}
export type Queue = Awaited<ReturnType<typeof listQueue>>;
