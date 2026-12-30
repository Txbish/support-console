import type { ApiErrorCode } from "@/client/api";
import type { CustomerOrder, CustomerRequestData } from "@/client/serialized";
import { money } from "./format";
import { ANSWERED, isAnswered, type Label } from "./labels";

export type OrderSummary = CustomerOrder;
export type CustomerAction = CustomerRequestData["actions"][number];

export const MAX_MESSAGE_LENGTH = 4000;

export const OUTCOME: Record<CustomerAction["outcome"], Label> = {
  DONE: { text: "Done", tone: "good" },
  WITH_OUR_TEAM: { text: "With our team", tone: "waiting" },
  DECLINED: { text: "Not approved", tone: "bad" },
};

export const itemNames = (order: OrderSummary) =>
  order.items.map((item) => (item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name)).join(", ");

const ORDER_STATE: Record<OrderSummary["status"], Label> = {
  PLACED: { text: "Not shipped yet", tone: "info" },
  SHIPPED: { text: "On its way", tone: "info" },
  DELIVERED: { text: "Delivered", tone: "good" },
  CANCELLED: { text: "Cancelled", tone: "neutral" },
};

/** Where an order is, or that its money came back. Cancelling always refunds, so it needs no mention. */
export function orderState({ status, paidPence, refundedPence }: OrderSummary): Label {
  if (refundedPence === 0 || status === "CANCELLED") return ORDER_STATE[status];
  return { text: refundedPence === paidPence ? "Refunded" : `${money(refundedPence)} refunded`, tone: "neutral" };
}

const orderPrefix = (order: OrderSummary) => `Order ${order.orderId} (${itemNames(order)}): `;

/** Names the order at the front of the message, and keeps whatever was already typed. */
export function draftForOrder(draft: string, order: OrderSummary, orders: readonly OrderSummary[]): string {
  const earlier = orders.map(orderPrefix).find((prefix) => draft.startsWith(prefix)) ?? "";
  return orderPrefix(order) + draft.slice(earlier.length);
}

export function actionText({ type, orderId }: CustomerAction): string {
  if (type === "HANDOFF") return orderId === null ? "Help from our team" : `Help with order ${orderId}`;
  const order = orderId === null ? "an order we couldn't find" : `order ${orderId}`;
  return type === "REFUND" ? `Refund for ${order}` : `Cancel ${order}`;
}

/**
 * Said when the agent stopped before it could reply, such as when the LLM is
 * unavailable. Null if there is a reply, or nothing was passed to a person.
 */
export function missingReplyText({ isAgentWorking, reply, actions }: CustomerRequestData): string | null {
  if (isAgentWorking || reply !== null || !actions.some(({ type }) => type === "HANDOFF")) return null;
  return "We couldn't finish this automatically, so we've passed it to our team.";
}

/**
 * Worth keeping in the list of requests. Greetings and questions stay in the
 * chat only, and the chat already shows what the agent is working on.
 */
export const isTracked = (request: CustomerRequestData) => !request.isAgentWorking && !isAnswered(request);

/** Where a whole request stands, for the list. Unfinished work comes first. */
export function requestLabel(request: CustomerRequestData): Label | null {
  if (request.isAgentWorking) return null;
  if (request.status === "OPEN" || request.status === "FOLLOW_UP") return OUTCOME.WITH_OUR_TEAM;
  if (request.status === "CLOSED") return { text: "Closed", tone: "neutral" };
  // Resolved only means nothing is left to do, not that every action was approved.
  const wasDeclined = request.actions.some(({ outcome }) => outcome === "DECLINED");
  return wasDeclined || isAnswered(request) ? ANSWERED : OUTCOME.DONE;
}

export function submitProblem(code: ApiErrorCode): { title: string; body: string } {
  switch (code) {
    case "RATE_LIMITED":
      return { title: "Too many requests", body: "Wait a few minutes, then send it again. It wasn't sent." };
    case "VALIDATION_FAILED":
      return { title: "That message can't be sent", body: "Check it isn't empty or too long." };
    default:
      return {
        title: "We don't know if that was sent",
        body: "Look for it in the chat before you send it again.",
      };
  }
}
