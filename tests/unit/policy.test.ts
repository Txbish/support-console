import { describe, expect, it } from "vitest";
import { decide, type CustomerHistory, type Order } from "@/domain/policy";
import { proposalSchema } from "@/domain/proposal";
import { deriveRequestStatus } from "@/domain/request-status";
import { cancellation, refund } from "../helpers/fixtures";

const NOW = new Date("2026-06-30T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const delivered: Order = {
  id: 1,
  customerId: "c",
  status: "DELIVERED",
  paidPence: 5000,
  refundedPence: 0,
  version: 1,
  placedAt: daysAgo(9),
  shippedAt: daysAgo(7),
  deliveredAt: daysAgo(5),
  cancelledAt: null,
};
const placed: Order = { ...delivered, status: "PLACED", shippedAt: null, deliveredAt: null };
const cleanHistory: CustomerHistory = {
  recentRefunds: 0,
  hasRecentHandoff: false,
  orderAwaitingReview: false,
  orderPreviouslyRejected: false,
  orderPreviouslyHandled: false,
  refusedInThisRequest: false,
};
const auto = { decision: "AUTO_EXECUTE" };
const refuse = (code: string) => ({ decision: "REFUSE", code });
const escalate = (...riskFlags: string[]) => ({ decision: "ESCALATE", riskFlags });

describe("refunds", () => {
  it.each([
    ["clean, exactly at the limit", {}, refund(1, 5000), {}, auto],
    ["last day of the window", { deliveredAt: daysAgo(30) }, refund(1, 5000), {}, auto],
    ["over the limit", { paidPence: 5001 }, refund(1, 5001), {}, escalate("AMOUNT_OVER_LIMIT")],
    ["partial", {}, refund(1, 4999), {}, escalate("PARTIAL_REFUND")],
    ["in transit", { status: "SHIPPED", deliveredAt: null }, refund(1, 5000), {}, escalate("NOT_DELIVERED")],
    ["outside the window", { deliveredAt: daysAgo(31) }, refund(1, 5000), {}, escalate("OUTSIDE_RETURN_WINDOW")],
    ["frequent refunds", {}, refund(1, 5000), { recentRefunds: 3 }, escalate("FREQUENT_REFUNDS")],
    ["already awaiting review", {}, refund(1, 5000), { orderAwaitingReview: true }, escalate("AWAITING_REVIEW")],
    ["rejected before", {}, refund(1, 5000), { orderPreviouslyRejected: true }, escalate("PREVIOUSLY_REJECTED")],
    ["damaged", {}, refund(1, 5000, { category: "DAMAGED" }), {}, escalate("DAMAGE_CLAIM")],
    ["not received", {}, refund(1, 5000, { category: "NOT_RECEIVED" }), {}, escalate("NOT_RECEIVED_CLAIM")],
    ["agent unsure", {}, refund(1, 5000, { isUnsure: true }), {}, escalate("AGENT_UNSURE")],
    ["more than was paid", {}, refund(1, 5001), {}, refuse("REFUND_EXCEEDS_PAYMENT")],
    ["already refunded", { refundedPence: 1 }, refund(1, 5000), {}, refuse("ORDER_ALREADY_REFUNDED")],
    ["more than was paid, not shipped yet", { status: "PLACED", deliveredAt: null }, refund(1, 5001), {}, refuse("REFUND_EXCEEDS_PAYMENT")],
    ["not shipped yet", { status: "PLACED", deliveredAt: null }, refund(1, 5000), {}, refuse("ORDER_NOT_SHIPPED")],
  ])("%s", (_name, order, proposal, history, expected) => {
    expect(
      decide({ ...delivered, ...order } as Order, proposal, { ...cleanHistory, ...history }, NOW),
    ).toEqual(expected);
  });

  it("reports every risk flag at once", () => {
    const order = { ...delivered, paidPence: 9000, deliveredAt: daysAgo(40) };
    expect(decide(order, refund(1, 9000, { category: "DAMAGED" }), cleanHistory, NOW)).toEqual(
      escalate("AMOUNT_OVER_LIMIT", "OUTSIDE_RETURN_WINDOW", "DAMAGE_CLAIM"),
    );
  });
});

describe("cancellations", () => {
  it.each([
    ["at the limit", { paidPence: 20000 }, auto],
    ["over the limit", { paidPence: 20001 }, escalate("AMOUNT_OVER_LIMIT")],
    ["shipped", { status: "SHIPPED" }, refuse("ORDER_SHIPPED")],
    ["delivered", { status: "DELIVERED" }, refuse("ORDER_SHIPPED")],
    ["already cancelled", { status: "CANCELLED" }, refuse("ORDER_ALREADY_CANCELLED")],
  ])("%s", (_name, order, expected) => {
    expect(decide({ ...placed, ...order } as Order, cancellation(1), cleanHistory, NOW)).toEqual(expected);
  });
});

describe("proposal validation", () => {
  it.each([0, -1, 10.5, Number.NaN, 3_000_000_000])("rejects amount %s", (amount) => {
    expect(proposalSchema.safeParse(refund(1, amount)).success).toBe(false);
  });
});

describe("request status", () => {
  const action = { type: "REFUND", reviewStatus: null, executionStatus: "NOT_EXECUTED" } as const;
  const executed = { ...action, executionStatus: "EXECUTED" } as const;

  it.each([
    ["run still active", [executed], true, "OPEN"],
    ["nothing recorded", [], false, "OPEN"],
    ["executed", [executed], false, "RESOLVED"],
    ["refused, then executed", [action, executed], false, "RESOLVED"],
    ["only refused", [action], false, "CLOSED"],
    ["another action is pending", [executed, { ...action, reviewStatus: "PENDING" }], false, "OPEN"],
    ["also handed off", [executed, { ...action, type: "HANDOFF" }], false, "OPEN"],
    ["blocked", [{ ...action, executionStatus: "BLOCKED" }], false, "FOLLOW_UP"],
  ] as const)("%s", (_name, requestActions, isRunActive, expected) => {
    expect(deriveRequestStatus(requestActions, isRunActive)).toBe(expected);
  });

  it("is resolved by an answer only when nothing was proposed", () => {
    expect(deriveRequestStatus([], false, true)).toBe("RESOLVED");
    expect(deriveRequestStatus([], true, true)).toBe("OPEN");
    expect(deriveRequestStatus([{ ...action, reviewStatus: "PENDING" }], false, true)).toBe("OPEN");
  });
});
