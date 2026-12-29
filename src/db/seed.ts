import { DrizzleQueryError, sql } from "drizzle-orm";
import { DatabaseError } from "pg";
import type { Db, Tx } from "./create-db";
import {
  actions,
  customers,
  orderItems,
  orders,
  refunds,
  reviewers,
  supportRequests,
} from "./schema";
import { CUSTOMERS, ORDERS, REVIEWERS, type SeedOrder } from "./seed-data";

const DAY_MS = 24 * 60 * 60 * 1000;

const daysBefore = (now: Date, days: number) =>
  new Date(now.getTime() - days * DAY_MS);

const optionalDaysBefore = (now: Date, days: number | undefined) =>
  days === undefined ? null : daysBefore(now, days);

type OrderStatus = (typeof orders.$inferInsert)["status"];

function orderStatus(order: SeedOrder): OrderStatus {
  if (order.cancelledDaysAgo !== undefined) return "CANCELLED";
  if (order.deliveredDaysAgo !== undefined) return "DELIVERED";
  if (order.shippedDaysAgo !== undefined) return "SHIPPED";
  return "PLACED";
}

const orderTotal = (order: SeedOrder) =>
  order.items.reduce((sum, i) => sum + i.quantity * i.unitPricePence, 0);

/** Records a past refund with the same request -> action -> refund trail as a live one. */
async function insertPastRefund(tx: Tx, order: SeedOrder, now: Date) {
  if (!order.refund) return;
  const at = daysBefore(now, order.refund.daysAgo);
  const amountPence = orderTotal(order);

  const [request] = await tx
    .insert(supportRequests)
    .values({
      customerId: CUSTOMERS[order.customer].id,
      message: order.refund.message,
      status: "RESOLVED",
      outcomeNote: "Completed before this demo started.",
      createdAt: at,
      finishedAt: at,
    })
    .returning({ id: supportRequests.id });

  const [action] = await tx
    .insert(actions)
    .values({
      requestId: request.id,
      orderId: order.id,
      type: orderStatus(order) === "CANCELLED" ? "CANCELLATION" : "REFUND",
      amountPence,
      category: "CHANGED_MIND",
      explanation: "Seeded history.",
      decision: "AUTO_EXECUTE",
      executionStatus: "EXECUTED",
      executedAt: at,
      createdAt: at,
    })
    .returning({ id: actions.id });

  await tx.insert(refunds).values({
    orderId: order.id,
    orderPaidPence: amountPence,
    actionId: action.id,
    amountPence,
    createdAt: at,
  });
}

const DEADLOCK = "40P01";
const MAX_RESET_ATTEMPTS = 3;

const isDeadlock = (error: unknown) =>
  error instanceof DrizzleQueryError &&
  error.cause instanceof DatabaseError &&
  error.cause.code === DEADLOCK;

/**
 * Deletes everything and restores the demo data, as one transaction.
 *
 * It locks whole tables, so it can deadlock with work in progress. Postgres
 * cancels one side and nothing is half done, so trying again is safe.
 */
export async function resetDemoData(
  db: Db,
  now = new Date(),
  addMore?: (tx: Tx) => Promise<void>,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await resetOnce(db, now, addMore);
    } catch (error) {
      if (!isDeadlock(error) || attempt === MAX_RESET_ATTEMPTS) throw error;
    }
  }
}

async function resetOnce(db: Db, now: Date, addMore?: (tx: Tx) => Promise<void>): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      TRUNCATE customers, reviewers, orders, order_items, support_requests,
               agent_runs, tool_calls, actions, refunds, request_updates
    `);
    await tx.insert(customers).values(Object.values(CUSTOMERS));
    await tx.insert(reviewers).values(Object.values(REVIEWERS));
    await tx.insert(orders).values(
      ORDERS.map((order) => ({
        id: order.id,
        customerId: CUSTOMERS[order.customer].id,
        status: orderStatus(order),
        paidPence: orderTotal(order),
        placedAt: daysBefore(now, order.placedDaysAgo),
        shippedAt: optionalDaysBefore(now, order.shippedDaysAgo),
        deliveredAt: optionalDaysBefore(now, order.deliveredDaysAgo),
        cancelledAt: optionalDaysBefore(now, order.cancelledDaysAgo),
      })),
    );
    await tx.insert(orderItems).values(
      ORDERS.flatMap((order) =>
        order.items.map((item) => ({ ...item, orderId: order.id })),
      ),
    );
    for (const order of ORDERS) await insertPastRefund(tx, order, now);
    await addMore?.(tx);
  });
}
