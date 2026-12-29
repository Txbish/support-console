import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetDemoData } from "@/db/seed";
import { CUSTOMERS, ORDERS, REVIEWERS } from "@/db/seed-data";
import { createTestDb } from "../helpers/test-db";

// Raw SQL on purpose: these rules must hold even when app code is bypassed.
const { db, pool } = createTestDb();

beforeEach(() => resetDemoData(db));
afterAll(() => pool.end());

const violates = (constraint: string) =>
  expect.objectContaining({ constraint });

async function insertRequest(): Promise<string> {
  const { rows } = await pool.query(
    "INSERT INTO support_requests (customer_id, message) VALUES ($1, 'help') RETURNING id",
    [CUSTOMERS.maria.id],
  );
  return rows[0].id;
}

async function insertAction(columns: Record<string, unknown> = {}): Promise<string> {
  const values: Record<string, unknown> = {
    request_id: await insertRequest(),
    order_id: 1043,
    type: "REFUND",
    amount_pence: 4200,
    category: "CHANGED_MIND",
    explanation: "test",
    decision: "AUTO_EXECUTE",
    execution_status: "EXECUTED",
    executed_at: new Date(),
    ...columns,
  };
  const names = Object.keys(values);
  const { rows } = await pool.query(
    `INSERT INTO actions (${names.join(", ")})
     VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    Object.values(values),
  );
  return rows[0].id;
}

const insertRefund = (actionId: string, amount = 4200, paid = 4200, orderId = 1043) =>
  pool.query(
    "INSERT INTO refunds (order_id, order_paid_pence, action_id, amount_pence) VALUES ($1, $2, $3, $4)",
    [orderId, paid, actionId, amount],
  );

async function readOrder(id: number) {
  const { rows } = await pool.query("SELECT * FROM orders WHERE id = $1", [id]);
  return rows[0];
}

describe("refund rules", () => {
  it("allows one refund, up to the amount paid", async () => {
    await insertRefund(await insertAction());
    expect((await readOrder(1043)).refunded_pence).toBe(4200);
  });

  it("rejects a second refund for the same order", async () => {
    const half = { amount_pence: 2100 };
    await insertRefund(await insertAction(half), 2100);
    await expect(insertRefund(await insertAction(half), 2100)).rejects.toEqual(
      violates("refunds_one_per_order"),
    );
  });

  it("lets exactly one of 20 simultaneous refunds through", async () => {
    const actionIds = await Promise.all(Array.from({ length: 20 }, () => insertAction()));
    const results = await Promise.allSettled(actionIds.map((id) => insertRefund(id)));

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS count FROM refunds WHERE order_id = 1043",
    );
    expect(rows[0].count).toBe(1);
  });

  it("rejects a refund larger than the payment", async () => {
    await expect(insertRefund(await insertAction({ amount_pence: 4201 }), 4201)).rejects.toEqual(
      violates("refunds_amount_within_payment"),
    );
  });

  it("rejects a refund that lies about how much was paid", async () => {
    await expect(insertRefund(await insertAction({ amount_pence: 9999 }), 9999, 9999)).rejects.toEqual(
      violates("refunds_order_paid_fk"),
    );
  });

  it("rejects a refund that differs from its action", async () => {
    await expect(insertRefund(await insertAction(), 1000)).rejects.toEqual(
      violates("refunds_match_action_fk"),
    );
    await expect(insertRefund(await insertAction(), 4200, 18900, 1044)).rejects.toEqual(
      violates("refunds_match_action_fk"),
    );
  });

  it("rejects a refund for an action that is still pending", async () => {
    const actionId = await insertAction({
      decision: "ESCALATE",
      review_status: "PENDING",
      execution_status: "NOT_EXECUTED",
      executed_at: null,
    });
    await expect(insertRefund(actionId)).rejects.toEqual(
      violates("refunds_action_executed"),
    );
  });

  it.each([
    "DELETE FROM refunds",
    "UPDATE refunds SET amount_pence = 1",
  ])("keeps refunds permanent: %s", async (statement) => {
    await expect(pool.query(statement)).rejects.toEqual(violates("refunds_permanent"));
  });

  it("won't let an order's refunded amount disagree with its refund", async () => {
    await expect(
      pool.query("UPDATE orders SET refunded_pence = 0 WHERE id = 1052"),
    ).rejects.toEqual(violates("orders_refunded_matches_refund"));
  });
});

describe("order rules", () => {
  it("can't cancel a shipped order", async () => {
    await expect(
      pool.query("UPDATE orders SET status = 'CANCELLED', cancelled_at = now() WHERE id = 1042"),
    ).rejects.toEqual(violates("orders_status_matches_dates"));
  });

  it("increments the version when the order ships", async () => {
    await pool.query("UPDATE orders SET status = 'SHIPPED', shipped_at = now() WHERE id = 1041");
    expect((await readOrder(1041)).version).toBe(2);
  });

  it("increments the version when the order is refunded", async () => {
    await insertRefund(await insertAction());
    expect((await readOrder(1043)).version).toBe(2);
  });

  it("keeps the version when nothing material changes", async () => {
    await pool.query("UPDATE orders SET status = status WHERE id = 1041");
    expect((await readOrder(1041)).version).toBe(1);
  });

  it("ignores attempts to set the version directly", async () => {
    await pool.query("UPDATE orders SET version = 99 WHERE id = 1041");
    expect((await readOrder(1041)).version).toBe(1);
  });
});

describe("action lifecycle", () => {
  const notExecuted = { execution_status: "NOT_EXECUTED", executed_at: null };
  const reviewed = { reviewed_by: REVIEWERS.sam.id, reviewed_at: new Date() };
  const escalated = { decision: "ESCALATE", ...notExecuted };

  it.each([
    ["pending", { ...escalated, review_status: "PENDING" }],
    ["rejected with a note", { ...escalated, ...reviewed, review_status: "REJECTED", review_note: "No proof" }],
    ["approved and executed", { decision: "ESCALATE", ...reviewed, review_status: "APPROVED" }],
    ["approved but blocked", { ...escalated, ...reviewed, review_status: "APPROVED", execution_status: "BLOCKED", error_code: "ORDER_ALREADY_REFUNDED" }],
    ["refused", { ...notExecuted, decision: "REFUSE", error_code: "ORDER_SHIPPED" }],
    ["handoff", { ...escalated, type: "HANDOFF", order_id: null, amount_pence: null }],
  ])("accepts: %s", async (_name, columns) => {
    await expect(insertAction(columns)).resolves.toBeTypeOf("string");
  });

  it.each([
    ["escalation without a review status", { ...escalated }, "actions_valid_lifecycle"],
    ["executed while pending", { decision: "ESCALATE", review_status: "PENDING" }, "actions_valid_lifecycle"],
    ["refused but executed", { decision: "REFUSE", error_code: "ORDER_SHIPPED" }, "actions_valid_lifecycle"],
    ["refused without a code", { ...notExecuted, decision: "REFUSE" }, "actions_valid_lifecycle"],
    ["approved by nobody", { decision: "ESCALATE", review_status: "APPROVED" }, "actions_review_is_attributed"],
    ["rejected without a note", { ...escalated, ...reviewed, review_status: "REJECTED" }, "actions_rejection_has_note"],
    ["executed without an order", { order_id: null }, "actions_executed_is_complete"],
  ])("rejects: %s", async (_name, columns, constraint) => {
    await expect(insertAction(columns)).rejects.toEqual(violates(constraint));
  });
});

describe("agent runs", () => {
  it("allows only one active run per request", async () => {
    const requestId = await insertRequest();
    const insertRun = () =>
      pool.query(
        "INSERT INTO agent_runs (request_id, model, lease_expires_at) VALUES ($1, 'test', now() + interval '1 minute')",
        [requestId],
      );
    await insertRun();
    await expect(insertRun()).rejects.toEqual(violates("agent_runs_one_active_per_request"));
  });
});

describe("demo data", () => {
  it("restores the original state after changes", async () => {
    await insertRefund(await insertAction());
    await resetDemoData(db);

    const { rows } = await pool.query(
      "SELECT id, refunded_pence > 0 AS refunded FROM orders ORDER BY id",
    );
    expect(rows).toEqual(
      ORDERS.map((o) => ({ id: o.id, refunded: o.refund !== undefined })),
    );
  });
});
