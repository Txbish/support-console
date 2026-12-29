import type { orders } from "@/db/schema";
import type { ErrorCode, RiskFlag } from "./codes";
import type { Proposal } from "./proposal";

export type Order = typeof orders.$inferSelect;

export const POLICY = {
  refundLimitPence: 50_00,
  /** Higher than refunds: the store still has the goods. */
  cancellationLimitPence: 200_00,
  returnWindowDays: 30,
  frequentRefundCount: 3,
  frequentRefundWindowDays: 90,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CustomerHistory {
  recentRefunds: number;
  /** Something was passed to a human, possibly about this order. */
  hasRecentHandoff: boolean;
  orderAwaitingReview: boolean;
  orderPreviouslyRejected: boolean;
  /** A human already settled something on this order, such as a replacement. */
  orderPreviouslyHandled: boolean;
  /** What the customer asked for was refused, so this may be the agent's own idea. */
  refusedInThisRequest: boolean;
}

export type PolicyDecision =
  | { decision: "REFUSE"; code: ErrorCode }
  | { decision: "ESCALATE"; riskFlags: RiskFlag[] }
  | { decision: "AUTO_EXECUTE" };

/**
 * Hard rules. These run before automatic execution AND before an approved
 * action executes, so a human can't override them.
 */
export function checkGuardrails(
  order: Pick<Order, "status" | "paidPence" | "refundedPence">,
  action: { type: "REFUND" | "CANCELLATION"; amountPence: number },
): ErrorCode | null {
  if (action.type === "CANCELLATION") {
    if (order.status === "CANCELLED") return "ORDER_ALREADY_CANCELLED";
    if (order.status !== "PLACED") return "ORDER_SHIPPED";
    if (order.refundedPence > 0) return "ORDER_ALREADY_REFUNDED";
    return null;
  }
  if (order.refundedPence > 0) return "ORDER_ALREADY_REFUNDED";
  if (order.status === "CANCELLED") return "ORDER_ALREADY_CANCELLED";
  if (action.amountPence > order.paidPence) return "REFUND_EXCEEDS_PAYMENT";
  // Refunding without cancelling would send the goods out for free.
  if (order.status === "PLACED") return "ORDER_NOT_SHIPPED";
  return null;
}

const CATEGORY_FLAGS = {
  CHANGED_MIND: null,
  DAMAGED: "DAMAGE_CLAIM",
  NOT_RECEIVED: "NOT_RECEIVED_CLAIM",
  WRONG_ITEM: "WRONG_ITEM_CLAIM",
  OTHER: "UNCLEAR_REASON",
} as const satisfies Record<string, RiskFlag | null>;

/** Null until the order is delivered. */
export const daysSinceDelivery = ({ deliveredAt }: Pick<Order, "deliveredAt">, now: Date): number | null =>
  deliveredAt && (now.getTime() - deliveredAt.getTime()) / DAY_MS;

export const isPastReturnWindow = (order: Pick<Order, "deliveredAt">, now: Date): boolean =>
  (daysSinceDelivery(order, now) ?? 0) > POLICY.returnWindowDays;

function refundRiskFlags(
  order: Order,
  proposal: Extract<Proposal, { type: "REFUND" }>,
  now: Date,
): (RiskFlag | null | false)[] {
  return [
    proposal.amountPence > POLICY.refundLimitPence && "AMOUNT_OVER_LIMIT",
    // An order can only be refunded once, so a wrong partial amount is permanent.
    proposal.amountPence < order.paidPence && "PARTIAL_REFUND",
    order.deliveredAt === null && "NOT_DELIVERED",
    isPastReturnWindow(order, now) && "OUTSIDE_RETURN_WINDOW",
    CATEGORY_FLAGS[proposal.category],
  ];
}

/** Reasons a valid action still needs a human. */
export function findRiskFlags(
  order: Order,
  proposal: Proposal,
  history: CustomerHistory,
  now: Date,
): RiskFlag[] {
  // What happened to this order says more than a handoff somewhere else.
  const hasOrderHistory =
    history.orderAwaitingReview || history.orderPreviouslyRejected || history.orderPreviouslyHandled;
  const flags: (RiskFlag | null | false)[] = [
    ...(proposal.type === "REFUND"
      ? refundRiskFlags(order, proposal, now)
      : [order.paidPence > POLICY.cancellationLimitPence && ("AMOUNT_OVER_LIMIT" as const)]),
    history.recentRefunds >= POLICY.frequentRefundCount && "FREQUENT_REFUNDS",
    history.hasRecentHandoff && !hasOrderHistory && "RECENT_HANDOFF",
    history.orderAwaitingReview && "AWAITING_REVIEW",
    history.orderPreviouslyRejected && "PREVIOUSLY_REJECTED",
    history.orderPreviouslyHandled && "PREVIOUSLY_HANDLED",
    proposal.isUnsure && "AGENT_UNSURE",
    history.refusedInThisRequest && "TRIED_AFTER_REFUSAL",
  ];
  return flags.filter((flag): flag is RiskFlag => Boolean(flag));
}

/** Auto-executes only when nothing at all is wrong. */
export function decide(
  order: Order,
  proposal: Proposal,
  history: CustomerHistory,
  now: Date,
): PolicyDecision {
  const code = checkGuardrails(order, {
    type: proposal.type,
    amountPence: proposalAmount(order, proposal),
  });
  if (code) return { decision: "REFUSE", code };

  const riskFlags = findRiskFlags(order, proposal, history, now);
  return riskFlags.length > 0
    ? { decision: "ESCALATE", riskFlags }
    : { decision: "AUTO_EXECUTE" };
}

export const proposalAmount = (order: Order, proposal: Proposal): number =>
  proposal.type === "REFUND" ? proposal.amountPence : order.paidPence;
