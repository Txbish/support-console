import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { executeAction } from "@/actions/execute";
import { proposeAction } from "@/actions/propose";
import { approveEscalation, rejectEscalation } from "@/actions/review";
import { guardDuplicateRefund } from "@/db/duplicate-refund";
import { actions, orders } from "@/db/schema";
import { resetDemoData } from "@/db/seed";
import { CUSTOMERS, REVIEWERS } from "@/db/seed-data";
import { cancellation, completeRun, countRefunds, escalate, readRow, refund, startRun, times, whileUncommitted } from "../helpers/fixtures";
import { createTestDb } from "../helpers/test-db";

const { db, pool } = createTestDb();
beforeEach(() => resetDemoData(db));
afterAll(() => pool.end());

const PARALLEL = 20;
const { sam, priya } = REVIEWERS;
const approve = (actionId: string, reviewerId: string = sam.id) =>
  approveEscalation(db, { actionId, reviewerId, expectedOrderVersion: 1 });

it("20 simultaneous refund requests create one refund", async () => {
  const contexts = await times(PARALLEL, () => startRun(pool, "maria"));
  const results = await Promise.all(contexts.map((c) => proposeAction(db, c, refund(1043, 4200))));

  expect(results.filter((r) => r.ok && r.decision === "AUTO_EXECUTE")).toHaveLength(1);
  expect(
    results.filter((r) => r.ok && r.decision === "REFUSE" && r.code === "ORDER_ALREADY_REFUNDED"),
  ).toHaveLength(PARALLEL - 1);
  expect(await countRefunds(pool, 1043)).toBe(1);
});

it("20 simultaneous approvals execute once", async () => {
  const { actionId } = await escalate(db, pool, "maria", refund(1044, 18900));
  const results = await times(PARALLEL, (i) => approve(actionId, i % 2 ? sam.id : priya.id));

  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(
    results.filter((r) => !r.ok && r.code === "ESCALATION_ALREADY_HANDLED"),
  ).toHaveLength(PARALLEL - 1);
  expect(await countRefunds(pool, 1044)).toBe(1);
});

it("two escalations for one order pay once", async () => {
  const first = await escalate(db, pool, "maria", refund(1044, 18900));
  const second = await escalate(db, pool, "maria", refund(1044, 18900));
  const results = await Promise.all([approve(first.actionId), approve(second.actionId, priya.id)]);

  expect(results).toContainEqual({ ok: true });
  expect(results).toContainEqual({ ok: false, code: "ORDER_ALREADY_REFUNDED" });
  expect(await countRefunds(pool, 1044)).toBe(1);
});

it("approve and reject together: only one wins", async () => {
  const { actionId } = await escalate(db, pool, "maria", refund(1044, 18900));
  const [approved, rejected] = await Promise.all([
    approve(actionId),
    rejectEscalation(db, { actionId, reviewerId: priya.id, note: "No", outcome: "CLOSE" }),
  ]);
  expect(approved.ok).not.toBe(rejected.ok);
  expect(await countRefunds(pool, 1044)).toBe(approved.ok ? 1 : 0);
});

it("simultaneous cancellations and refunds pay once", async () => {
  const contexts = await times(PARALLEL, () => startRun(pool, "maria"));
  await Promise.all(
    contexts.map((c, i) => proposeAction(db, c, i % 2 ? cancellation(1041) : refund(1041, 3500))),
  );
  expect(await countRefunds(pool, 1041)).toBe(1);
  expect(await readRow(pool, "orders", 1041)).toMatchObject({ status: "CANCELLED" });
});

it("a cancellation that waits behind a shipment is refused", async () => {
  const context = await startRun(pool, "maria");
  const result = await whileUncommitted(
    pool,
    "UPDATE orders SET status = 'SHIPPED', shipped_at = now() WHERE id = $1",
    [1041],
    1,
    () => proposeAction(db, context, cancellation(1041)),
  );
  expect(result).toMatchObject({ decision: "REFUSE", code: "ORDER_SHIPPED" });
  expect(await countRefunds(pool, 1041)).toBe(0);
});

it("refunds sent together can't slip past the frequent-refund flag", async () => {
  const orderIds = Array.from({ length: 10 }, (_, i) => 2000 + i);
  await pool.query(
    `INSERT INTO orders (id, customer_id, status, paid_pence, shipped_at, delivered_at)
     SELECT id, $1, 'DELIVERED', 1000, now(), now() FROM unnest($2::int[]) AS id`,
    [CUSTOMERS.maria.id, orderIds],
  );
  const contexts = await times(orderIds.length, () => startRun(pool, "maria"));
  const results = await Promise.all(
    contexts.map((c, i) => proposeAction(db, c, refund(orderIds[i], 1000))),
  );
  expect(results.filter((r) => r.ok && r.decision === "AUTO_EXECUTE")).toHaveLength(3);
  expect(results.filter((r) => r.ok && r.decision === "ESCALATE")).toHaveLength(7);
});

it("a request with two escalations closes when both are rejected together", async () => {
  const context = await startRun(pool, "maria");
  const results = [
    await proposeAction(db, context, refund(1044, 18900)),
    await proposeAction(db, context, refund(1045, 3000)),
  ];
  await completeRun(pool, context);

  // Holding the request makes both rejections reach their final step together.
  await whileUncommitted(
    pool,
    "SELECT 1 FROM support_requests WHERE id = $1 FOR UPDATE",
    [context.requestId],
    2,
    () =>
      Promise.all(
        results.map((r) =>
          rejectEscalation(db, {
            actionId: r.ok ? r.actionId : "",
            reviewerId: sam.id,
            note: "No",
            outcome: "CLOSE",
          }),
        ),
      ),
  );
  expect(await readRow(pool, "support_requests", context.requestId)).toMatchObject({ status: "CLOSED" });
});

it("the database still stops a duplicate if code forgets every lock", async () => {
  const context = await startRun(pool, "maria");
  const [order] = await db.select().from(orders).where(eq(orders.id, 1043));

  const unlockedRefund = () =>
    guardDuplicateRefund(() =>
      db.transaction(async (tx) => {
        const now = new Date();
        const [action] = await tx
          .insert(actions)
          .values({
            requestId: context.requestId,
            orderId: 1043,
            type: "REFUND",
            amountPence: 4200,
            category: "CHANGED_MIND",
            explanation: "No locks, no checks",
            decision: "AUTO_EXECUTE",
            executionStatus: "EXECUTED",
            executedAt: now,
          })
          .returning();
        await executeAction(tx, order, { id: action.id, type: "REFUND", amountPence: 4200 }, now);
        return { ok: true as const };
      }),
    );
  const results = await times(PARALLEL, unlockedRefund);

  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(
    results.filter((r) => !r.ok && r.code === "ORDER_ALREADY_REFUNDED"),
  ).toHaveLength(PARALLEL - 1);
  expect(await countRefunds(pool, 1043)).toBe(1);
});
