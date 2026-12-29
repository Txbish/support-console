import { describe, expect, it } from "vitest";
import type { ReviewCommand } from "@/client/api";
import type { Detail, DetailAction, DetailOrder } from "@/client/serialized";
import { RISK_FLAGS } from "@/domain/codes";
import {
  approvalBlocker,
  approveEffect,
  approveLabel,
  canResolve,
  describeReply,
  isRepeat,
  orderChanges,
  rejectOptions,
} from "@/presentation/decision";
import { elapsed, money } from "@/presentation/format";
import { actionName, actionStatus, actionTitle, escalationReasons, isQueueTab, queueReasons, queueStatus } from "@/presentation/labels";

const AT = "2026-12-30T10:00:00.000Z";

const action = (extra: Partial<DetailAction> = {}): DetailAction => ({
  id: "a1",
  type: "REFUND",
  category: "CHANGED_MIND",
  orderId: 1044,
  amountPence: 18900,
  explanation: "test",
  decision: "ESCALATE",
  riskFlags: ["AMOUNT_OVER_LIMIT"],
  errorCode: null,
  reviewStatus: "PENDING",
  executionStatus: "NOT_EXECUTED",
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
  executedAt: null,
  createdAt: AT,
  ...extra,
});
const handoff = (extra: Partial<DetailAction> = {}) =>
  action({ id: "h1", type: "HANDOFF", category: "REPLACEMENT", amountPence: null, riskFlags: [], reviewStatus: null, ...extra });

const order = (extra: Partial<DetailOrder> = {}): DetailOrder => ({
  id: 1044,
  customerId: "c1",
  status: "DELIVERED",
  paidPence: 18900,
  refundedPence: 0,
  version: 1,
  placedAt: AT,
  shippedAt: AT,
  deliveredAt: AT,
  cancelledAt: null,
  items: [],
  ...extra,
});

const request = (actions: DetailAction[], extra: Partial<Detail> = {}): Detail => ({
  id: "r1",
  message: "help",
  status: "OPEN",
  createdAt: AT,
  finishedAt: null,
  outcomeNote: null,
  updates: [],
  related: [],
  handledBy: null,
  customer: { name: "Maria Lopez", email: "maria@example.com", recentRefunds: 0 },
  orders: [order()],
  otherOrders: [],
  actions,
  run: null,
  ...extra,
});

describe("button labels", () => {
  it("states the effect of approving", () => {
    expect(approveLabel(action({ amountPence: 8400 }))).toBe("Approve and refund £84.00");
    expect(approveLabel(action({ type: "CANCELLATION" }))).toBe("Approve, cancel order and refund £189.00");
  });

  it("predicts what approving does to the request", () => {
    const pending = action();
    expect(approveEffect(request([pending]), pending)).toMatch(/marked resolved/);
    expect(approveEffect(request([pending, handoff()]), pending)).toMatch(/stays open/);
    expect(approveEffect(request([pending], { status: "FOLLOW_UP" }), pending)).toMatch(/stays in follow-up/);
  });

  it("never promises to close a request that rejecting would leave open", () => {
    const pending = action();
    const labels = (detail: Detail) => rejectOptions(detail, pending).map(({ label }) => label);
    expect(labels(request([pending]))).toEqual(["Reject and close request", "Reject and move to Follow-ups"]);
    expect(labels(request([pending, action({ id: "a2" })]))[0]).toBe("Reject this refund only");
    const done = action({ id: "a2", decision: "AUTO_EXECUTE", reviewStatus: null, executionStatus: "EXECUTED" });
    expect(labels(request([pending, done]))[0]).toBe("Reject and mark resolved");
    expect(labels(request([pending], { status: "FOLLOW_UP" }))).toEqual(["Reject, request stays in follow-up"]);
  });
});

it("recognises the same message sent again", () => {
  expect(isRepeat({ message: "Replace my  vase" }, { message: " replace my vase\n" })).toBe(true);
  expect(isRepeat({ message: "Replace my vase" }, { message: "Replace my mug" })).toBe(false);
});

describe("what a reviewer can do", () => {
  it("offers to settle only once nothing is pending or running", () => {
    expect(canResolve(request([handoff()]))).toBe(true);
    expect(canResolve(request([handoff(), action()]))).toBe(false);
    expect(canResolve(request([handoff()], { status: "RESOLVED" }))).toBe(false);
    const run = { status: "PROCESSING" as const, model: "m", reply: null, errorCode: null, startedAt: AT, finishedAt: null, toolCalls: [] };
    expect(canResolve(request([handoff()], { run }))).toBe(false);
  });

  it("knows when approval has become impossible", () => {
    expect(approvalBlocker(action(), order())).toBeNull();
    expect(approvalBlocker(action(), order({ refundedPence: 18900 }))).toBe("ORDER_ALREADY_REFUNDED");
    expect(approvalBlocker(action({ type: "CANCELLATION" }), order({ status: "SHIPPED" }))).toBe("ORDER_SHIPPED");
    expect(approvalBlocker(handoff(), order())).toBeNull();
  });

  it("lists only the facts that changed", () => {
    expect(orderChanges(order(), order({ version: 2, refundedPence: 18900 }))).toEqual([
      { label: "Refunded", before: "£0.00", after: "£189.00" },
    ]);
    expect(orderChanges(order(), order())).toEqual([]);
  });
});

describe("answers to a decision", () => {
  const approve: ReviewCommand = { kind: "approve", actionId: "a1", expectedOrderVersion: 1 };
  const decided = (extra: Partial<DetailAction>) =>
    request([action({ reviewedBy: "Sam Taylor", reviewedAt: AT, ...extra })]);

  it("tells the second reviewer who decided, and that they changed nothing", () => {
    const approved = decided({ reviewStatus: "APPROVED", executionStatus: "EXECUTED" });
    const notice = describeReply(approve, { ok: false, code: "ESCALATION_ALREADY_HANDLED", request: approved }, "Priya Shah");
    expect(notice).toMatchObject({ tone: "info", body: expect.stringContaining("It ran once") });
    expect(notice.title).toMatch(/^Approved by Sam Taylor on/);
  });

  it("doesn't claim money moved when the first reviewer rejected", () => {
    const rejected = decided({ reviewStatus: "REJECTED" });
    const notice = describeReply(approve, { ok: false, code: "ESCALATION_ALREADY_HANDLED", request: rejected }, "Priya Shah");
    expect(notice.title).toMatch(/^Rejected by Sam Taylor/);
    expect(notice.body).toContain("no money moved");
  });

  it("doesn't guess what happened when the server sent no state", () => {
    const notice = describeReply(approve, { ok: false, code: "ESCALATION_ALREADY_HANDLED", request: null }, "Priya Shah");
    expect(notice.body).not.toMatch(/money/);
  });

  it("recognises the reviewer's own earlier click", () => {
    const approved = decided({ reviewStatus: "APPROVED", executionStatus: "EXECUTED" });
    const notice = describeReply(approve, { ok: false, code: "ESCALATION_ALREADY_HANDLED", request: approved }, "Sam Taylor");
    expect(notice.title).toMatch(/^Approved by you/);
    expect(notice.body).toContain("Your earlier click was saved");
  });

  it("mentions follow-up only if the request moved there", () => {
    const reply = (detail: Detail) => ({ ok: false as const, code: "ORDER_SHIPPED" as const, request: detail });
    const blocked = decided({ reviewStatus: "APPROVED", executionStatus: "BLOCKED" });
    expect(describeReply(approve, reply({ ...blocked, status: "FOLLOW_UP" }), "Sam Taylor").body).toContain("needs follow-up");
    expect(describeReply(approve, reply(blocked), "Sam Taylor").body).not.toContain("follow-up");
    expect(describeReply(approve, reply(request([action()])), "Sam Taylor").body).not.toContain("follow-up");
  });

  it.each([
    "STALE_ORDER_VERSION", "REQUEST_ALREADY_HANDLED", "REQUEST_AWAITING_DECISION", "ESCALATION_NOT_FOUND", "VALIDATION_FAILED",
  ] as const)("explains %s even without the current state", (code) => {
    const notice = describeReply(approve, { ok: false, code, request: null }, "Sam Taylor");
    expect(notice.tone).toBe("info");
    expect(`${notice.title} ${notice.body}`).not.toContain(code);
  });

  it.each([
    [action(), "Refund made"],
    [action({ type: "CANCELLATION" }), "Order cancelled"],
  ])("confirms what ran", (approved, title) => {
    const body = "£189.00 was refunded.";
    expect(describeReply(approve, { ok: true, request: request([approved]) }, "Sam Taylor")).toEqual({ tone: "good", title, body });
  });
});

describe("labels", () => {
  it("has wording for every risk flag", () => {
    const reasons = escalationReasons(action({ riskFlags: [...RISK_FLAGS] }));
    expect(reasons).toHaveLength(RISK_FLAGS.length);
    for (const { text } of reasons) expect(text).not.toMatch(/_/);
  });

  it("still shows a flag it doesn't know", () => {
    expect(escalationReasons(action({ riskFlags: ["NEW_FLAG"] }))[0].text).toBe("NEW_FLAG");
  });

  it("uses the limit that applies to the action", () => {
    expect(escalationReasons(action())[0].text).toContain("£50.00");
    expect(escalationReasons(action({ type: "CANCELLATION" }))[0].text).toContain("£200.00");
  });

  it("names actions", () => {
    expect(actionTitle(action())).toBe("Refund £189.00 on order 1044");
    expect(actionTitle(action({ type: "CANCELLATION" }))).toBe("Cancel order 1044 and refund £189.00");
    expect(actionTitle(action({ orderId: null }))).toBe("Refund £189.00 on an unknown order");
    expect(actionTitle(action({ type: "CANCELLATION", orderId: null, amountPence: null }))).toBe("Cancel an unknown order");
    expect(actionTitle(handoff())).toBe("Replacement requested, order 1044");
    expect(actionTitle(handoff({ orderId: null }))).toBe("Replacement requested");
  });

  it("leaves the amount out of names used beside an amount column", () => {
    expect(actionName(action())).toBe("Refund order 1044");
    expect(actionName(action({ type: "CANCELLATION" }))).toBe("Cancel order 1044");
    expect(actionName(action({ orderId: null }))).toBe("Refund unknown order");
    expect(actionName(handoff())).toBe("Replacement requested, order 1044");
  });

  it("shows how a handoff stands, because it has no result of its own", () => {
    expect(queueStatus(handoff(), "OPEN").text).toBe("Needs review");
    expect(queueStatus(handoff(), "RESOLVED").text).toBe("Resolved");
    // A rejected action stays rejected, even while its request is being followed up.
    expect(queueStatus(action({ reviewStatus: "REJECTED" }), "FOLLOW_UP").text).toBe("Rejected");
  });

  it("puts what blocked an action before why it was escalated", () => {
    expect(queueReasons(action({ errorCode: "ORDER_SHIPPED" }))).toEqual([
      "The order has already shipped",
      "Over the £50.00 limit for automatic refunds",
    ]);
    expect(queueReasons(action({ riskFlags: [] }))).toEqual([]);
    expect(queueReasons(handoff())).toEqual(["Only a person can arrange a replacement"]);
  });

  it("only accepts tabs that exist", () => {
    expect(isQueueTab("FOLLOW_UP")).toBe(true);
    for (const value of [null, "", "NOPE", "toString"]) expect(isQueueTab(value)).toBe(false);
  });

  it("separates every way an action can end", () => {
    const states = [
      action(),
      action({ decision: "AUTO_EXECUTE", reviewStatus: null, executionStatus: "EXECUTED" }),
      action({ decision: "REFUSE", reviewStatus: null }),
      action({ reviewStatus: "REJECTED" }),
      action({ reviewStatus: "APPROVED", executionStatus: "EXECUTED" }),
      action({ reviewStatus: "APPROVED", executionStatus: "BLOCKED" }),
      handoff(),
    ];
    expect(new Set(states.map((state) => actionStatus(state).text)).size).toBe(states.length);
  });
});

it("formats money and waiting time", () => {
  const start = Date.parse(AT);
  expect(money(5)).toBe("£0.05");
  expect([0, 5, 60, 180, 1440, 2880].map((minutes) => elapsed(AT, start + minutes * 60_000))).toEqual([
    "under 1 min", "5 min", "1 hour", "3 hours", "1 day", "2 days",
  ]);
  expect(elapsed(AT, start - 5000)).toBe("under 1 min");
});
