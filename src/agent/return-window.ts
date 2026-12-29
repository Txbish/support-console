import { daysSinceDelivery, isPastReturnWindow, POLICY, type Order } from "@/domain/policy";

const RULE = `${POLICY.returnWindowDays} days from delivery`;

function countDays(days: number): string {
  const whole = Math.floor(days);
  if (whole < 1) return "less than a day";
  return whole === 1 ? "1 day" : `${whole} days`;
}

/** Where an order stands in the return window, in words the agent can repeat. */
export function describeReturnWindow(
  order: Pick<Order, "status" | "deliveredAt" | "refundedPence">,
  now: Date,
): string {
  if (order.status === "CANCELLED" || order.refundedPence > 0) {
    return `${RULE}, but it no longer applies because the order was already cancelled or refunded`;
  }
  const days = daysSinceDelivery(order, now);
  if (days === null) return `${RULE}, not started because the order isn't marked as delivered`;
  return isPastReturnWindow(order, now)
    ? `${RULE}, ended ${countDays(days - POLICY.returnWindowDays)} ago, so a colleague must approve any refund`
    : `${RULE}, ${countDays(POLICY.returnWindowDays - days)} left`;
}
