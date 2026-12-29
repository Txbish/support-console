import { and, count, eq, gte } from "drizzle-orm";
import type { Tx } from "@/db/create-db";
import { actions, orders, refunds, supportRequests } from "@/db/schema";
import { POLICY, type CustomerHistory } from "@/domain/policy";
import type { RequestStatus } from "@/domain/request-status";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Call with the customer locked, or concurrent refunds can be missed. */
export async function readHistory(
  tx: Tx,
  customerId: string,
  orderId: number,
  now: Date,
): Promise<CustomerHistory> {
  const since = new Date(now.getTime() - POLICY.frequentRefundWindowDays * DAY_MS);
  const [{ recentRefunds }] = await tx
    .select({ recentRefunds: count() })
    .from(refunds)
    .innerJoin(orders, eq(orders.id, refunds.orderId))
    .where(and(eq(orders.customerId, customerId), gte(refunds.createdAt, since)));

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
    orderAwaitingReview: outcomes.includes("AWAITING"),
    orderPreviouslyRejected: outcomes.includes("REJECTED"),
    orderPreviouslyHandled: outcomes.includes("HANDLED"),
  };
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
