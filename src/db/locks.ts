import { and, eq } from "drizzle-orm";
import type { Tx } from "./create-db";
import { actions, customers, orders, supportRequests } from "./schema";

/*
 * Lock order, everywhere: customer, order, action, run, request.
 * Skip any that don't apply, but never reorder: that is what prevents deadlocks.
 *
 * A transaction that waited for a lock reads the latest committed row once it
 * gets it. This relies on READ COMMITTED, the Postgres default.
 */

/** Serialises a customer's actions, so each one counts the refunds before it. */
export async function lockCustomer(tx: Tx, customerId: string) {
  await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, customerId))
    .for("update");
}

/** Someone else's order looks exactly like a missing one. */
export async function lockOrder(tx: Tx, orderId: number, customerId: string) {
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
    .for("update");
  return order;
}

export async function lockAction(tx: Tx, actionId: string) {
  const [action] = await tx
    .select()
    .from(actions)
    .where(eq(actions.id, actionId))
    .for("update");
  return action;
}

export async function lockRequest(tx: Tx, requestId: string) {
  const [request] = await tx
    .select()
    .from(supportRequests)
    .where(eq(supportRequests.id, requestId))
    .for("update");
  return request;
}
