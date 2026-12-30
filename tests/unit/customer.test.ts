import { describe, expect, it } from "vitest";
import type { CustomerRequestData } from "@/client/serialized";
import { draftForOrder, orderState, isTracked, missingReplyText, requestLabel, type OrderSummary } from "@/presentation/customer";

const mug: OrderSummary = {
  orderId: 1042,
  status: "DELIVERED",
  paidPence: 2800,
  refundedPence: 0,
  canStillAskFor: "a refund",
  returnWindow: "30 days from delivery, 5 days left",
  placedOn: "2026-12-01",
  shippedOn: "2026-12-03",
  deliveredOn: "2026-12-05",
  cancelledOn: null,
  items: [{ name: "Ceramic mug", quantity: 2, unitPricePence: 1400 }],
};
const lamp: OrderSummary = { ...mug, orderId: 1045, items: [{ name: "Desk lamp", quantity: 1, unitPricePence: 3000 }] };
const orders = [mug, lamp];

describe("draftForOrder", () => {
  it("starts a message about the order", () => {
    expect(draftForOrder("", mug, orders)).toBe("Order 1042 (2 × Ceramic mug): ");
  });

  it("keeps what was already typed", () => {
    expect(draftForOrder("It arrived broken.", lamp, orders)).toBe("Order 1045 (Desk lamp): It arrived broken.");
  });

  it("swaps the order when another one was picked first", () => {
    const first = draftForOrder("It arrived broken.", mug, orders);
    expect(draftForOrder(first, lamp, orders)).toBe("Order 1045 (Desk lamp): It arrived broken.");
  });
});

describe("isTracked", () => {
  const request = { isAgentWorking: false, status: "RESOLVED", actions: [] } as unknown as CustomerRequestData;

  it("leaves out answers and unfinished work, but keeps real requests", () => {
    expect(isTracked(request)).toBe(false);
    expect(isTracked({ ...request, status: "OPEN", isAgentWorking: true })).toBe(false);
    expect(isTracked({ ...request, status: "OPEN" })).toBe(true);
  });
});

describe("missingReplyText", () => {
  const stopped = {
    isAgentWorking: false,
    status: "OPEN",
    reply: null,
    actions: [{ type: "HANDOFF", outcome: "WITH_OUR_TEAM" }],
  } as unknown as CustomerRequestData;

  it("explains a request that was passed on without a reply", () => {
    expect(missingReplyText(stopped)).toMatch(/passed it to our team/);
  });

  it("stays quiet when there is a reply, or may still be one", () => {
    expect(missingReplyText({ ...stopped, reply: "A colleague will review it." })).toBeNull();
    expect(missingReplyText({ ...stopped, isAgentWorking: true })).toBeNull();
  });

  it("stays quiet when nothing was passed on", () => {
    expect(missingReplyText({ ...stopped, actions: [] })).toBeNull();
  });
});

describe("requestLabel", () => {
  const request = (outcomes: CustomerRequestData["actions"][number]["outcome"][]) =>
    ({
      isAgentWorking: false,
      status: "RESOLVED",
      actions: outcomes.map((outcome) => ({ outcome })),
    }) as CustomerRequestData;

  it("says done when everything asked for was done", () => {
    expect(requestLabel(request(["DONE", "DONE"]))?.text).toBe("Done");
  });

  it("says answered when nothing needed doing", () => {
    expect(requestLabel(request([]))?.text).toBe("Answered");
  });

  it("doesn't say done when something was turned down", () => {
    expect(requestLabel(request(["DONE", "DECLINED"]))?.text).toBe("Answered");
  });
});

describe("orderState", () => {
  const state = (changes: Partial<OrderSummary>) => orderState({ ...mug, ...changes }).text;

  it.each([
    ["PLACED", "Not shipped yet"],
    ["SHIPPED", "On its way"],
    ["DELIVERED", "Delivered"],
    ["CANCELLED", "Cancelled"],
  ] as const)("says where an order is: %s", (status, text) => {
    expect(state({ status })).toBe(text);
  });

  it("says when the money came back", () => {
    expect(state({ refundedPence: 2800 })).toBe("Refunded");
    expect(state({ refundedPence: 1400 })).toBe("£14.00 refunded");
    expect(state({ status: "CANCELLED", refundedPence: 2800 })).toBe("Cancelled");
  });
});
