import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { proposeAction, recordHandoff } from "@/actions/propose";
import { resetDemoData } from "@/db/seed";
import { cancellation, countRefunds, escalate, readRow, refund, startRun, whileUncommitted } from "../helpers/fixtures";
import { createTestDb } from "../helpers/test-db";

const { db, pool } = createTestDb();
beforeEach(() => resetDemoData(db));
afterAll(() => pool.end());

describe("proposals", () => {
  it("executes a clean refund", async () => {
    const result = await proposeAction(db, await startRun(pool, "maria"), refund(1043, 4200));
    expect(result).toMatchObject({ ok: true, decision: "AUTO_EXECUTE" });
    expect(await readRow(pool, "orders", 1043)).toMatchObject({ refunded_pence: 4200 });
  });

  it("cancels an unshipped order and refunds it", async () => {
    await proposeAction(db, await startRun(pool, "maria"), cancellation(1041));
    expect(await readRow(pool, "orders", 1041)).toMatchObject({
      status: "CANCELLED",
      refunded_pence: 3500,
    });
  });

  it.each([
    ["over the limit", "maria", refund(1044, 18900), "AMOUNT_OVER_LIMIT"],
    ["outside the return window", "maria", refund(1045, 3000), "OUTSIDE_RETURN_WINDOW"],
    ["in transit", "maria", refund(1042, 2800), "NOT_DELIVERED"],
    ["frequent refunds", "james", refund(1049, 2500), "FREQUENT_REFUNDS"],
    ["expensive cancellation", "aisha", cancellation(1050), "AMOUNT_OVER_LIMIT"],
  ] as const)("escalates without moving money: %s", async (_name, customer, proposal, flag) => {
    const result = await proposeAction(db, await startRun(pool, customer), proposal);
    expect(result).toMatchObject({ decision: "ESCALATE", riskFlags: [flag] });
    expect(await countRefunds(pool, proposal.orderId)).toBe(0);
  });

  it.each([
    ["more than was paid", "maria", refund(1043, 4201), "REFUND_EXCEEDS_PAYMENT"],
    ["already refunded", "aisha", refund(1052, 4800), "ORDER_ALREADY_REFUNDED"],
    ["cancel a shipped order", "maria", cancellation(1042), "ORDER_SHIPPED"],
    ["cancel twice", "aisha", cancellation(1053), "ORDER_ALREADY_CANCELLED"],
    ["invented order", "maria", refund(999999, 100), "ORDER_NOT_FOUND"],
    ["someone else's order", "aisha", refund(1043, 4200), "ORDER_NOT_FOUND"],
  ] as const)("refuses and records: %s", async (_name, customer, proposal, code) => {
    const result = await proposeAction(db, await startRun(pool, customer), proposal);
    expect(result).toMatchObject({ decision: "REFUSE", code });
    const actionId = result.ok ? result.actionId : "";
    expect(await readRow(pool, "actions", actionId)).toMatchObject({
      error_code: code,
      execution_status: "NOT_EXECUTED",
    });
  });

  it("can't dodge an escalation by proposing the same order again", async () => {
    await escalate(db, pool, "maria", refund(1043, 4200, { category: "DAMAGED" }));
    const retry = await proposeAction(db, await startRun(pool, "maria"), refund(1043, 4200));
    expect(retry).toMatchObject({ decision: "ESCALATE", riskFlags: ["AWAITING_REVIEW"] });
  });

  it("escalates a refund for an order that was handed to a human", async () => {
    const context = await startRun(pool, "aisha");
    await recordHandoff(db, context, { orderId: 1051, category: "REPLACEMENT", explanation: "Smashed" });
    expect(await proposeAction(db, context, refund(1051, 3200))).toMatchObject({
      decision: "ESCALATE",
      riskFlags: ["AWAITING_REVIEW"],
    });
  });
});

describe("fencing", () => {
  it.each([
    ["recovery moved to the next attempt", "attempt = 2"],
    ["the lease expired", "lease_expires_at = now() - interval '1 second'"],
    ["the run was marked expired", "status = 'EXPIRED', finished_at = now()"],
  ])("stops a late worker: %s", async (_name, change) => {
    const context = await startRun(pool, "maria");
    await pool.query(`UPDATE agent_runs SET ${change} WHERE id = $1`, [context.runId]);

    const expired = { ok: false, code: "AGENT_RUN_EXPIRED" };
    expect(await proposeAction(db, context, refund(1043, 4200))).toEqual(expired);
    expect(
      await recordHandoff(db, context, { orderId: null, category: "UNCLEAR", explanation: "?" }),
    ).toEqual(expired);
    expect(await countRefunds(pool, 1043)).toBe(0);
  });

  it("stops a worker when recovery commits while it waits for a lock", async () => {
    const context = await startRun(pool, "maria");
    const late = await whileUncommitted(
      pool,
      "UPDATE agent_runs SET attempt = attempt + 1 WHERE id = $1",
      [context.runId],
      1,
      () => proposeAction(db, context, refund(1043, 4200)),
    );
    expect(late).toEqual({ ok: false, code: "AGENT_RUN_EXPIRED" });
    expect(await countRefunds(pool, 1043)).toBe(0);
  });

  it("rejects a run that belongs to another customer", async () => {
    const maria = await startRun(pool, "maria");
    const aisha = await startRun(pool, "aisha");
    const mixed = { ...maria, runId: aisha.runId };
    expect(await proposeAction(db, mixed, refund(1043, 4200))).toMatchObject({ ok: false });
  });
});
