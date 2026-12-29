import { and, count, eq, gte, ne, or } from "drizzle-orm";
import type { Db, Tx } from "@/db/create-db";
import { actions, orders, refunds, supportRequests } from "@/db/schema";
import { AGENT_STOPPED_CATEGORY } from "@/domain/proposal";
import { POLICY, type CustomerHistory } from "@/domain/policy";
import type { RequestStatus } from "@/domain/request-status";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Refunds that count towards the frequent-refund flag. */
export async function countRecentRefunds(db: Db | Tx, customerId: string, now: Date): Promise<number> {
  const since = new Date(now.getTime() - POLICY.frequentRefundWindowDays * DAY_MS);
  const [{ recentRefunds }] = await db
    .select({ recentRefunds: count() })
    .from(refunds)
    .innerJoin(orders, eq(orders.id, refunds.orderId))
    .where(and(eq(orders.customerId, customerId), gte(refunds.createdAt, since)));
  return recentRefunds;
}

/** Call with the customer locked, or concurrent refunds can be missed. */
export async function readHistory(
  tx: Tx,
  customerId: string,
  orderId: number,
  requestId: string,
  now: Date,
): Promise<CustomerHistory> {
  const recentRefunds = await countRecentRefunds(tx, customerId, now);
  const touchedByHumans = await tx
    .select({
      reviewStatus: actions.reviewStatus,
      requestStatus: supportRequests.status,
    })
    .from(actions)
    .innerJoin(supportRequests, eq(supportRequests.id, actions.requestId))
    .where(and(eq(actions.orderId, orderId), eq(actions.decision, "ESCALATE")));
  const outcomes = touchedByHumans.map(humanOutcome);

  return {
    recentRefunds,
    hasRecentHandoff: await hasRecentHandoff(tx, customerId, now),
    orderAwaitingReview: outcomes.includes("AWAITING"),
    orderPreviouslyRejected: outcomes.includes("REJECTED"),
    orderPreviouslyHandled: outcomes.includes("HANDLED"),
    refusedInThisRequest: await wasRefused(tx, requestId, orderId),
  };
}

/**
 * ORDER_NOT_SHIPPED doesn't count: cancelling is then the right way to return
 * the money, and gives the customer what they asked for.
 */
async function wasRefused(tx: Tx, requestId: string, orderId: number): Promise<boolean> {
  const refusals = await tx.$count(
    actions,
    and(
      eq(actions.requestId, requestId),
      eq(actions.orderId, orderId),
      eq(actions.decision, "REFUSE"),
      ne(actions.errorCode, "ORDER_NOT_SHIPPED"),
    ),
  );
  return refusals > 0;
}

/**
 * The agent chooses which order a handoff names, so it may be missing or wrong.
 * Any recent one therefore counts against all of the customer's orders. After
 * the return window, refunds need a human anyway.
 */
async function hasRecentHandoff(tx: Tx, customerId: string, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - POLICY.returnWindowDays * DAY_MS);
  const handoffs = await tx
    .select({ id: actions.id })
    .from(actions)
    .innerJoin(supportRequests, eq(supportRequests.id, actions.requestId))
    .where(
      and(
        eq(supportRequests.customerId, customerId),
        eq(actions.type, "HANDOFF"),
        gte(actions.createdAt, since),
        // If the agent merely crashed, nothing was given to the customer until
        // a human acts. Otherwise one provider outage would block everything.
        or(ne(actions.category, AGENT_STOPPED_CATEGORY), ne(supportRequests.status, "OPEN")),
      ),
    )
    .limit(1);
  return handoffs.length > 0;
}

/** Handoffs have no review status, so their request's status says how they ended. */
function humanOutcome(escalation: {
  reviewStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
  requestStatus: RequestStatus;
}): "AWAITING" | "REJECTED" | "HANDLED" {
  const { reviewStatus, requestStatus } = escalation;
  if (reviewStatus === "PENDING") return "AWAITING";
  if (reviewStatus === "REJECTED") return "REJECTED";
  if (reviewStatus === "APPROVED" || requestStatus === "RESOLVED") return "HANDLED";
  return requestStatus === "CLOSED" ? "REJECTED" : "AWAITING";
}
