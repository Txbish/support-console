import type { OrderSummary } from "@/presentation/customer";
import { OrderChips } from "./order-chips";

/** What a customer sees before their first request. */
export const Welcome = ({ name, orders, onPickOrder }: {
  name: string;
  orders: OrderSummary[];
  onPickOrder: (order: OrderSummary) => void;
}) => (
  <div className="my-auto w-full max-w-3xl animate-rise py-10">
    <p className="text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
      <span className="block text-tomato">Hello {name.split(" ")[0]}</span>
      What went wrong?
    </p>
    {orders.length > 0 && (
      <>
        <p className="mt-8 mb-3 text-lg text-muted">Start from one of your orders, or just type below.</p>
        <OrderChips orders={orders} onPick={onPickOrder} />
      </>
    )}
  </div>
);
