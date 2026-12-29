import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { proposeAction, recordHandoff } from "@/actions/propose";
import { approveEscalation, rejectEscalation, resolveRequest } from "@/actions/review";
import { resetDemoData } from "@/db/seed";
import { REVIEWERS } from "@/db/seed-data";
import { readReviewDetail } from "@/requests/review-detail";
import { cancellation, completeRun, countRefunds, escalate, readRow, refund, shipOrder, startRun } from "../helpers/fixtures";
import { createTestDb } from "../helpers/test-db";

const { db, pool } = createTestDb();
beforeEach(() => resetDemoData(db));
afterAll(() => pool.end());

const sam = REVIEWERS.sam.id;
const priya = REVIEWERS.priya.id;
const approve = (actionId: string, expectedOrderVersion = 1, reviewerId: string = sam) =>
  approveEscalation(db, { actionId, reviewerId, expectedOrderVersion });

const alreadyHandled = { ok: false, code: "REQUEST_ALREADY_HANDLED" };

describe("approve", () => {
  it("executes the refund and resolves the request", async () => {
    const { actionId, requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    expect(await approve(actionId)).toEqual({ ok: true });
    expect(await countRefunds(pool, 1044)).toBe(1);
    expect(await readRow(pool, "actions", actionId)).toMatchObject({
      review_status: "APPROVED",
      execution_status: "EXECUTED",
      reviewed_by: sam,
    });
    expect(await readRow(pool, "support_requests", requestId)).toMatchObject({ status: "RESOLVED" });
  });

  it("tells a second reviewer it was handled, even with an old version", async () => {
    const { actionId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await approve(actionId);
    expect(await approve(actionId, 1, priya)).toEqual({
      ok: false,
      code: "ESCALATION_ALREADY_HANDLED",
    });
  });

  it("asks for another look when the order changed but is still valid", async () => {
    const { actionId } = await escalate(db, pool, "maria", refund(1042, 2800));
    await pool.query("UPDATE orders SET status = 'DELIVERED', delivered_at = now() WHERE id = 1042");

    expect(await approve(actionId, 1)).toEqual({ ok: false, code: "STALE_ORDER_VERSION" });
    expect(await countRefunds(pool, 1042)).toBe(0);
    expect(await readRow(pool, "actions", actionId)).toMatchObject({ review_status: "PENDING" });
    expect(await approve(actionId, 2)).toEqual({ ok: true });
  });

  it("blocks a cancellation if the order shipped while waiting", async () => {
    const { actionId, requestId } = await escalate(db, pool, "aisha", cancellation(1050));
    await shipOrder(pool, 1050);

    // Even a reviewer who has seen the new version can't override a guardrail.
    expect(await approve(actionId, 2)).toEqual({ ok: false, code: "ORDER_SHIPPED" });
    expect(await readRow(pool, "orders", 1050)).toMatchObject({ status: "SHIPPED", refunded_pence: 0 });
    expect(await readRow(pool, "actions", actionId)).toMatchObject({
      review_status: "APPROVED",
      execution_status: "BLOCKED",
      error_code: "ORDER_SHIPPED",
    });
    expect(await readRow(pool, "support_requests", requestId)).toMatchObject({ status: "FOLLOW_UP" });
  });

  it("can't approve a refused action", async () => {
    const result = await proposeAction(db, await startRun(pool, "maria"), refund(1043, 9999));
    const actionId = result.ok ? result.actionId : "";
    expect(await approve(actionId)).toEqual({ ok: false, code: "ESCALATION_NOT_FOUND" });
  });
});

describe("reject", () => {
  it.each([
    ["CLOSE", "CLOSED"],
    ["FOLLOW_UP", "FOLLOW_UP"],
  ] as const)("%s leaves the request %s and moves no money", async (outcome, status) => {
    const { actionId, requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    const rejection = { actionId, reviewerId: sam, note: "No proof", outcome };

    expect(await rejectEscalation(db, rejection)).toEqual({ ok: true });
    expect(await countRefunds(pool, 1044)).toBe(0);
    expect(await readRow(pool, "support_requests", requestId)).toMatchObject({ status, outcome_note: "No proof" });
    expect(await approve(actionId)).toEqual({ ok: false, code: "ESCALATION_ALREADY_HANDLED" });
  });
});

describe("resolve", () => {
  type Outcome = "RESOLVED" | "CLOSED" | "FOLLOW_UP";
  const resolve = (requestId: string, expectedStatus: "OPEN" | "FOLLOW_UP", outcome: Outcome) =>
    resolveRequest(db, { requestId, reviewerId: sam, note: `Now ${outcome}`, expectedStatus, outcome });

  async function handOff() {
    const context = await startRun(pool, "aisha");
    await recordHandoff(db, context, { orderId: 1051, category: "REPLACEMENT", explanation: "Smashed" });
    await completeRun(pool, context);
    return context.requestId;
  }

  it("takes a handoff through follow-up to resolved, once", async () => {
    const requestId = await handOff();
    expect(await resolve(requestId, "OPEN", "FOLLOW_UP")).toEqual({ ok: true });
    expect(await resolve(requestId, "FOLLOW_UP", "RESOLVED")).toEqual({ ok: true });
    expect(await resolve(requestId, "FOLLOW_UP", "CLOSED")).toEqual(alreadyHandled);
  });

  it("keeps every note, but none from a refused update", async () => {
    const requestId = await handOff();
    await resolve(requestId, "OPEN", "FOLLOW_UP");
    await resolve(requestId, "OPEN", "CLOSED");
    await resolve(requestId, "FOLLOW_UP", "RESOLVED");
    expect((await readReviewDetail(db, requestId))?.updates).toMatchObject([
      { reviewer: "Sam Taylor", status: "FOLLOW_UP", note: "Now FOLLOW_UP" },
      { reviewer: "Sam Taylor", status: "RESOLVED", note: "Now RESOLVED" },
    ]);
  });

  it("lists the customer's other orders, newest first, and nobody else's", async () => {
    const context = await startRun(pool, "maria");
    await recordHandoff(db, context, { orderId: null, category: "UNCLEAR", explanation: "Which order?" });
    const unlinked = await readReviewDetail(db, context.requestId);
    expect(unlinked?.orders).toEqual([]);
    expect(unlinked?.otherOrders.map(({ id }) => id)).toEqual([1041, 1042, 1043, 1044, 1045]);
    expect(unlinked?.otherOrders[0].items).toMatchObject([{ name: "Canvas tote bag" }]);

    const linked = await readReviewDetail(db, await handOff());
    expect(linked?.orders.map(({ id }) => id)).toEqual([1051]);
    expect(linked?.otherOrders.map(({ id }) => id)).toEqual([1050, 1053, 1052]);
  });

  it("shows the customer's other requests that a person has or had", async () => {
    const [open, handled, current] = [await handOff(), await handOff(), await handOff()];
    await resolve(handled, "OPEN", "RESOLVED");
    await escalate(db, pool, "maria", refund(1044, 18900));
    const related = (await readReviewDetail(db, current))?.related;
    expect(related?.map(({ id }) => id)).toEqual([handled, open]);
    // Aisha's automatic refunds from the demo data aren't listed: no person was involved.
    const later = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
    expect((await readReviewDetail(db, current, later))?.related.map(({ id }) => id)).toEqual([open]);
  });

  it.each([
    ["OPEN", "CLOSED"],
    ["FOLLOW_UP", "FOLLOW_UP"],
  ] as const)("can't overwrite a follow-up from a stale screen: %s to %s", async (seen, outcome) => {
    const requestId = await handOff();
    await resolve(requestId, "OPEN", "FOLLOW_UP");
    expect(await resolve(requestId, seen, outcome)).toEqual(alreadyHandled);
    expect(await readRow(pool, "support_requests", requestId)).toMatchObject({
      status: "FOLLOW_UP",
      outcome_note: "Now FOLLOW_UP",
    });
  });

  it.each([
    ["CLOSED", "PREVIOUSLY_REJECTED"],
    ["RESOLVED", "PREVIOUSLY_HANDLED"],
  ] as const)("remembers a handoff that was %s", async (outcome, flag) => {
    await resolve(await handOff(), "OPEN", outcome);
    const retry = await proposeAction(db, await startRun(pool, "aisha"), refund(1051, 3200));
    expect(retry).toMatchObject({ decision: "ESCALATE", riskFlags: [flag] });
  });

  it("can't skip an escalation that still needs a decision", async () => {
    const { requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    expect(await resolve(requestId, "OPEN", "RESOLVED")).toEqual({ ok: false, code: "REQUEST_AWAITING_DECISION" });
  });
});
