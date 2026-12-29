import { describe, expect, it } from "vitest";
import { describeReturnWindow } from "@/agent/return-window";
import { isPastReturnWindow } from "@/domain/policy";

const NOW = new Date("2026-12-30T12:00:00Z");
const deliveredDaysAgo = (days: number) => ({
  status: "DELIVERED" as const,
  deliveredAt: new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000),
  refundedPence: 0,
});

describe("describeReturnWindow", () => {
  it.each([
    [0, "30 days left"],
    [6.5, "23 days left"],
    [29, "1 day left"],
    [29.5, "less than a day left"],
    [30, "less than a day left"],
    [30.5, "ended less than a day ago"],
    [31, "ended 1 day ago"],
    [61, "ended 31 days ago"],
  ])("%d days after delivery: %s", (days, expected) => {
    expect(describeReturnWindow(deliveredDaysAgo(days), NOW)).toContain(expected);
  });

  it.each([30, 30.001])("agrees with the policy at the edge: %d days", (days) => {
    const order = deliveredDaysAgo(days);
    expect(describeReturnWindow(order, NOW).includes("ended")).toBe(isPastReturnWindow(order, NOW));
  });

  it("hasn't started before delivery", () => {
    const order = { status: "SHIPPED" as const, deliveredAt: null, refundedPence: 0 };
    expect(describeReturnWindow(order, NOW)).toContain("not started");
  });

  it.each([
    { ...deliveredDaysAgo(2), refundedPence: 4200 },
    { status: "CANCELLED" as const, deliveredAt: null, refundedPence: 3500 },
  ])("no longer applies once cancelled or refunded: $status", (order) => {
    expect(describeReturnWindow(order, NOW)).toContain("no longer applies");
  });
});
