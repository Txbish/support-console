import type { DetailOrder, QueueRow } from "@/client/serialized";
import type { ErrorCode, RiskFlag } from "@/domain/codes";
import { POLICY } from "@/domain/policy";
import { SYSTEM_HANDOFF_CATEGORIES } from "@/domain/proposal";
import type { RequestStatus } from "@/domain/request-status";
import type { QueueTab } from "@/requests/queue";
import { money } from "./format";

export type Tone = "neutral" | "info" | "waiting" | "good" | "bad";
export interface Label {
  text: string;
  tone: Tone;
}

/** The parts of an action that the queue and the review page both have. */
export type ActionSummary = Omit<QueueRow["actions"][number], "requestId">;

export const QUEUE_TAB_LABELS: Record<QueueTab, string> = {
  NEEDS_REVIEW: "Needs review",
  FOLLOW_UP: "Follow-ups",
  EXECUTED: "Executed",
  REFUSED: "Refused",
  ALL: "All requests",
};

export const isQueueTab = (value: string | null): value is QueueTab =>
  value !== null && Object.hasOwn(QUEUE_TAB_LABELS, value);

export const ORDER_STATUS: Record<DetailOrder["status"], string> = {
  PLACED: "Not shipped",
  SHIPPED: "Shipped, not delivered",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const REQUEST_STATUS: Record<RequestStatus, Label> = {
  OPEN: { text: "Open", tone: "waiting" },
  FOLLOW_UP: { text: "Needs follow-up", tone: "waiting" },
  RESOLVED: { text: "Resolved", tone: "good" },
  CLOSED: { text: "Closed", tone: "neutral" },
};

export const ANSWERED: Label = { text: "Answered", tone: "neutral" };

/** Resolved with nothing proposed only happens when the agent just answered. */
export const isAnswered = (request: { status: RequestStatus; actions: readonly unknown[] }) =>
  request.status === "RESOLVED" && request.actions.length === 0;

const HANDOFF_TITLES: Record<string, string> = {
  REPLACEMENT: "Replacement requested",
  UNCLEAR: "Unclear request",
  OTHER: "Needs a person",
  AGENT_STOPPED: "Agent stopped before finishing",
  CUSTOMER_ASKED: "Customer asked for a person",
};

const HANDOFF_REASONS: Record<string, string> = {
  REPLACEMENT: "Only a person can arrange a replacement",
  UNCLEAR: "The agent couldn't tell what the customer needs",
  OTHER: "The agent can't do what the customer asked for",
  AGENT_STOPPED: "The agent stopped before finishing",
  CUSTOMER_ASKED: "The agent's answer wasn't enough for the customer",
};

/** Without the amount, for tables that give it a column of its own. */
export function actionName(action: Pick<ActionSummary, "type" | "category" | "orderId" | "amountPence">): string {
  if (action.type === "HANDOFF") return actionTitle(action);
  const order = action.orderId === null ? "unknown order" : `order ${action.orderId}`;
  return `${action.type === "REFUND" ? "Refund" : "Cancel"} ${order}`;
}

export function actionTitle(action: Pick<ActionSummary, "type" | "category" | "orderId" | "amountPence">): string {
  if (action.type === "HANDOFF") {
    const title = HANDOFF_TITLES[action.category] ?? HANDOFF_TITLES.OTHER;
    return action.orderId === null ? title : `${title}, order ${action.orderId}`;
  }
  // Refused proposals can name an order this customer doesn't have, so it isn't stored.
  const order = action.orderId === null ? "an unknown order" : `order ${action.orderId}`;
  const amount = action.amountPence === null ? null : money(action.amountPence);
  if (action.type === "REFUND") return `Refund ${amount ?? "an unknown amount"} on ${order}`;
  return amount ? `Cancel ${order} and refund ${amount}` : `Cancel ${order}`;
}

/** What was decided about one action. Says nothing about the customer's request. */
export function actionStatus(
  action: Pick<ActionSummary, "type" | "decision" | "reviewStatus" | "executionStatus">,
): Label {
  if (action.type === "HANDOFF") return { text: "Passed to a person", tone: "neutral" };
  if (action.decision === "AUTO_EXECUTE") return { text: "Executed automatically", tone: "good" };
  if (action.decision === "REFUSE") return { text: "Refused", tone: "bad" };
  if (action.reviewStatus === "REJECTED") return { text: "Rejected", tone: "bad" };
  if (action.reviewStatus === "PENDING") return { text: "Needs review", tone: "waiting" };
  return action.executionStatus === "EXECUTED"
    ? { text: "Approved and executed", tone: "good" }
    : { text: "Approved but blocked", tone: "bad" };
}

const HANDOFF_STATUS: Record<RequestStatus, Label> = {
  ...REQUEST_STATUS,
  OPEN: { text: "Needs review", tone: "waiting" },
};

/** A handoff has no result of its own, so in a list its request's status says how it stands. */
export const queueStatus = (action: ActionSummary, requestStatus: RequestStatus): Label =>
  action.type === "HANDOFF" ? HANDOFF_STATUS[requestStatus] : actionStatus(action);

/** Where a reason came from, because the two deserve different amounts of trust. */
export type ReasonSource = "records" | "agent";
export interface Reason {
  text: string;
  source: ReasonSource;
}

const limit = (type: ActionSummary["type"]) =>
  type === "CANCELLATION"
    ? `Over the ${money(POLICY.cancellationLimitPence)} limit for automatic cancellations`
    : `Over the ${money(POLICY.refundLimitPence)} limit for automatic refunds`;

const RISK_REASONS: Record<Exclude<RiskFlag, "AMOUNT_OVER_LIMIT">, Reason> = {
  PARTIAL_REFUND: { source: "records", text: "Partial refund. An order can only be refunded once, so the rest can't follow later" },
  NOT_DELIVERED: { source: "records", text: "Not delivered when this was proposed" },
  OUTSIDE_RETURN_WINDOW: { source: "records", text: `Outside the ${POLICY.returnWindowDays}-day return window` },
  FREQUENT_REFUNDS: { source: "records", text: `${POLICY.frequentRefundCount} or more refunds in ${POLICY.frequentRefundWindowDays} days` },
  RECENT_HANDOFF: { source: "records", text: "This customer recently needed a person for another request" },
  AWAITING_REVIEW: { source: "records", text: "Another request for this order is already waiting" },
  PREVIOUSLY_REJECTED: { source: "records", text: "A reviewer already rejected an action on this order" },
  PREVIOUSLY_HANDLED: { source: "records", text: "A person already handled a request about this order" },
  DAMAGE_CLAIM: { source: "agent", text: "Customer says it arrived damaged" },
  NOT_RECEIVED_CLAIM: { source: "agent", text: "Customer says it never arrived" },
  WRONG_ITEM_CLAIM: { source: "agent", text: "Customer says they got the wrong item" },
  UNCLEAR_REASON: { source: "agent", text: "The customer's reason isn't clear" },
  AGENT_UNSURE: { source: "agent", text: "The agent was unsure" },
  TRIED_AFTER_REFUSAL: { source: "records", text: "The agent's first attempt was refused, so check the customer asked for this" },
};

const hasReason = (flag: string): flag is keyof typeof RISK_REASONS => Object.hasOwn(RISK_REASONS, flag);

export function escalationReasons(
  action: Pick<ActionSummary, "type" | "category" | "riskFlags">,
): Reason[] {
  if (action.type === "HANDOFF") {
    const isFromCode = SYSTEM_HANDOFF_CATEGORIES.includes(action.category);
    const text = HANDOFF_REASONS[action.category] ?? HANDOFF_REASONS.OTHER;
    return [{ text, source: isFromCode ? "records" : "agent" }];
  }
  return action.riskFlags.map((flag) => {
    if (flag === "AMOUNT_OVER_LIMIT") return { source: "records", text: limit(action.type) };
    // An unknown flag is still a reason to be careful, so show it as it is.
    return hasReason(flag) ? RISK_REASONS[flag] : { source: "records", text: flag };
  });
}

const CODE_TEXT: Partial<Record<ErrorCode, string>> = {
  ORDER_NOT_FOUND: "This customer has no such order",
  ORDER_ALREADY_REFUNDED: "The order has already been refunded",
  ORDER_ALREADY_CANCELLED: "The order has already been cancelled",
  ORDER_SHIPPED: "The order has already shipped",
  ORDER_NOT_SHIPPED: "The order hasn't shipped, so it should be cancelled instead of refunded",
  REFUND_EXCEEDS_PAYMENT: "The refund is more than the customer paid",
  AGENT_RUN_EXPIRED: "The agent stopped responding",
  AGENT_STEP_LIMIT: "The agent took too many steps",
  AGENT_FAILED: "The agent failed",
  PROVIDER_TIMEOUT: "The AI provider took too long",
  VALIDATION_FAILED: "The input wasn't valid",
};

/** `code` is a plain string because the database stores it as text. */
export const codeText = (code: string) => CODE_TEXT[code as ErrorCode] ?? code;

/** Why an action needs, or was denied, a decision. Empty if it simply ran. */
export const queueReasons = (action: ActionSummary): string[] => [
  ...(action.errorCode ? [codeText(action.errorCode)] : []),
  ...escalationReasons(action).map(({ text }) => text),
];
