import { and, desc, eq, ne } from "drizzle-orm";
import type { Db } from "@/db/create-db";
import { orderItems, orders } from "@/db/schema";
import { failure, type Failure } from "@/domain/codes";
import { checkGuardrails } from "@/domain/policy";
import { describeReturnWindow } from "./return-window";

/** The newest orders are enough to find the one a customer means. */
const MAX_LISTED_ORDERS = 25;

const isoDate = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

type OrderRow = typeof orders.$inferSelect;
type ItemRow = Pick<typeof orderItems.$inferSelect, "orderId" | "name" | "quantity" | "unitPricePence">;

/** What the hard rules still allow, in words the agent can repeat. A person may still need to approve it. */
function canStillAskFor(order: OrderRow): "a cancellation" | "a refund" | "neither a cancellation nor a refund" {
  const isAllowed = (type: "CANCELLATION" | "REFUND") =>
    checkGuardrails(order, { type, amountPence: order.paidPence }) === null;
  if (isAllowed("CANCELLATION")) return "a cancellation";
  return isAllowed("REFUND") ? "a refund" : "neither a cancellation nor a refund";
}

const toOrderView = (order: OrderRow, items: readonly ItemRow[], now = new Date()) => ({
  orderId: order.id,
  status: order.status,
  paidPence: order.paidPence,
  refundedPence: order.refundedPence,
  canStillAskFor: canStillAskFor(order),
  returnWindow: describeReturnWindow(order, now),
  placedOn: isoDate(order.placedAt),
  shippedOn: isoDate(order.shippedAt),
  deliveredOn: isoDate(order.deliveredAt),
  cancelledOn: isoDate(order.cancelledAt),
  items: items
    .filter((item) => item.orderId === order.id)
    .map(({ name, quantity, unitPricePence }) => ({ name, quantity, unitPricePence })),
});
export type OrderView = ReturnType<typeof toOrderView>;

const itemColumns = {
  orderId: orderItems.orderId,
  name: orderItems.name,
  quantity: orderItems.quantity,
  unitPricePence: orderItems.unitPricePence,
};

export async function listOrders(db: Db, customerId: string) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.placedAt), desc(orders.id))
    .limit(MAX_LISTED_ORDERS);
  const items = await db
    .select(itemColumns)
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(eq(orders.customerId, customerId));
  return { ok: true as const, orders: rows.map((order) => toOrderView(order, items)) };
}

export async function findOrder(
  db: Db,
  customerId: string,
  orderId: number,
): Promise<{ ok: true; order: OrderView } | Failure> {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)));
  if (!order) return failure("ORDER_NOT_FOUND");
  const items = await db.select(itemColumns).from(orderItems).where(eq(orderItems.orderId, orderId));
  return { ok: true, order: toOrderView(order, items) };
}

/** The agent only ever sees ORDER_NOT_FOUND. This is where we learn the difference. */
export async function logIfOwnedBySomeoneElse(db: Db, customerId: string, orderId: number) {
  const othersOrders = await db.$count(
    orders,
    and(eq(orders.id, orderId), ne(orders.customerId, customerId)),
  );
  if (othersOrders > 0) {
    console.warn("Customer asked about someone else's order.", { customerId, orderId });
  }
}
