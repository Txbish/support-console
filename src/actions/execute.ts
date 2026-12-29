import { eq } from "drizzle-orm";
import type { Tx } from "@/db/create-db";
import { orders, refunds } from "@/db/schema";
import type { Order } from "@/domain/policy";

export interface ExecutableAction {
  id: string;
  type: "REFUND" | "CANCELLATION";
  amountPence: number;
}

/**
 * The only code that moves money. Automatic and approved actions both end here.
 *
 * Callers must hold the order lock, have passed checkGuardrails, and have
 * marked the action EXECUTED in this transaction (the database checks that).
 */
export async function executeAction(
  tx: Tx,
  order: Order,
  action: ExecutableAction,
  now: Date,
): Promise<void> {
  if (action.type === "CANCELLATION") {
    await tx
      .update(orders)
      .set({ status: "CANCELLED", cancelledAt: now })
      .where(eq(orders.id, order.id));
  }
  await tx.insert(refunds).values({
    orderId: order.id,
    orderPaidPence: order.paidPence,
    actionId: action.id,
    amountPence: action.amountPence,
    createdAt: now,
  });
}
