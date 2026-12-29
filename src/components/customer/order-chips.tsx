import { PackageIcon } from "@/components/icons";
import { itemNames, type OrderSummary } from "@/presentation/customer";

export const OrderChips = ({ orders, onPick }: {
  orders: OrderSummary[];
  onPick: (order: OrderSummary) => void;
}) => (
  <ul aria-label="Your orders" className="flex flex-wrap gap-2">
    {orders.map((order) => (
      <li key={order.orderId}>
        <button
          type="button"
          onClick={() => onPick(order)}
          className="flex min-h-12 items-center gap-2.5 rounded-full bg-pink py-2 pr-5 pl-4 font-bold transition-colors hover:bg-pink-deep focus-visible:-outline-offset-2"
        >
          <PackageIcon aria-hidden weight="duotone" className="size-6 text-tomato" />
          {itemNames(order)}
          <span className="font-medium text-muted tabular-nums">{order.orderId}</span>
        </button>
      </li>
    ))}
  </ul>
);
