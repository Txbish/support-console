import type { Ref } from "react";
import type { DetailAction, DetailOrder } from "@/client/serialized";
import { money } from "@/presentation/format";
import { actionName } from "@/presentation/labels";
import { PrintedSlip, Receipt, ReceiptHeading, type ReceiptLine, type StampTone } from "../receipt";

/** Only for what the server has recorded, never for a click still on its way. */
export function stampFor({ type, decision, reviewStatus, executionStatus }: DetailAction): { text: string; tone: StampTone } | undefined {
  if (executionStatus === "EXECUTED") return { text: type === "CANCELLATION" ? "Cancelled" : "Refunded", tone: "good" };
  if (reviewStatus === "REJECTED") return { text: "Rejected", tone: "bad" };
  return decision === "REFUSE" ? { text: "Refused", tone: "bad" } : undefined;
}

const orderLines = (order: DetailOrder): ReceiptLine[] =>
  order.items.map((item) => ({
    name: item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name,
    value: money(item.quantity * item.unitPricePence),
  }));

/** Says how the action's amount relates to the order's, whenever the two differ. */
function totalLines({ amountPence, reviewStatus }: DetailAction, order: DetailOrder): ReceiptLine[] {
  const wasRefundedBefore = reviewStatus === "PENDING" && order.refundedPence > 0;
  const isWholeOrder = amountPence === null || amountPence === order.paidPence;
  return [
    { name: "Order paid", value: money(order.paidPence) },
    ...(wasRefundedBefore ? [{ name: "Already refunded", value: money(order.refundedPence) }] : []),
    ...(isWholeOrder ? [] : [{ name: "This refund", value: money(amountPence) }]),
  ];
}

/** The amount on the slip is the proposal's. The lines under it come from the order. */
export function ActionReceipt({ action, order, customerName, headingRef }: {
  action: DetailAction;
  order: DetailOrder | undefined;
  customerName: string;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <PrintedSlip className="mx-3.5">
      <Receipt
        heading={
          <ReceiptHeading
            amount={action.amountPence === null ? null : money(action.amountPence)}
            text={actionName(action)}
            headingRef={headingRef}
          />
        }
        groups={[
          order ? orderLines(order) : [],
          [
            ...(order ? totalLines(action, order) : []),
            { name: "Customer", value: customerName },
          ],
        ]}
        stamp={stampFor(action)}
      />
    </PrintedSlip>
  );
}
