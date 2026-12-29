import { CaretRightIcon } from "@/components/icons";
import { itemNames, orderState, type OrderSummary } from "@/presentation/customer";
import { formatDate, money } from "@/presentation/format";
import { Receipt, type ReceiptLine } from "../receipt";
import { Badge, Button } from "../ui";

function dateLines({ placedOn, shippedOn, deliveredOn, cancelledOn }: OrderSummary): ReceiptLine[] {
  const dates: [string, string | null][] = [
    ["Placed", placedOn],
    ["Shipped", shippedOn],
    ["Delivered", deliveredOn],
    ["Cancelled", cancelledOn],
  ];
  return dates.flatMap(([name, date]) => (date ? [{ name, value: formatDate(date) }] : []));
}

const OrderSlip = ({ order }: { order: OrderSummary }) => (
  <Receipt
    heading={<p className="font-bold">Order {order.orderId}</p>}
    groups={[
      order.items.map(({ name, quantity, unitPricePence }) => ({
        name: quantity > 1 ? `${quantity} × ${name}` : name,
        value: money(quantity * unitPricePence),
      })),
      dateLines(order),
      [
        { name: "Paid", value: money(order.paidPence) },
        ...(order.refundedPence > 0 ? [{ name: "Refunded", value: money(order.refundedPence) }] : []),
      ],
    ]}
  />
);

/** Each order opens to show its slip. Opening one closes the last. */
export const OrderList = ({ orders, group, onPick }: {
  orders: OrderSummary[];
  /** Must differ between lists on the same page. */
  group: string;
  onPick: (order: OrderSummary) => void;
}) => (
  <ul className="space-y-0.5">
    {orders.map((order) => (
      <li key={order.orderId}>
        <details name={group} className="group">
          <summary className="cursor-pointer rounded-2xl px-3.5 py-3 transition-colors hover:bg-pink-deep">
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-bold">{itemNames(order)}</span>
              <span className="tabular-nums">{money(order.paidPence)}</span>
              <CaretRightIcon aria-hidden weight="bold" className="size-4 text-muted transition-transform duration-200 group-open:rotate-90" />
            </span>
            <span className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted tabular-nums">Order {order.orderId}</span>
              <Badge label={orderState(order)} />
            </span>
          </summary>
          <div className="space-y-2 px-2 pt-1 pb-4">
            <div className="overflow-hidden">
              <div className="animate-print">
                <OrderSlip order={order} />
              </div>
            </div>
            <Button className="w-full" onClick={() => onPick(order)}>
              Ask about this order
            </Button>
          </div>
        </details>
      </li>
    ))}
  </ul>
);
