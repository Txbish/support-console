import { useRef } from "react";
import { PackageIcon, XIcon } from "@/components/icons";
import type { OrderSummary } from "@/presentation/customer";
import { Button } from "../ui";
import { OrderList } from "./order-list";

/** The order list for screens with no room for the sidebar. */
export function OrdersDialog({ orders, onPick }: { orders: OrderSummary[]; onPick: (order: OrderSummary) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button onClick={() => dialog.current?.showModal()}>
        <PackageIcon aria-hidden weight="duotone" className="size-5 text-tomato" />
        Your orders
      </Button>
      <dialog
        ref={dialog}
        aria-label="Your orders"
        // A click on the dialog itself, and not on what's in it, is a click on the backdrop.
        onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
        className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-[1.75rem] bg-pink text-ink backdrop:bg-ox-deep/60 open:animate-rise"
      >
        <div className="px-3 pt-3 pb-8">
          <div className="flex items-center justify-between pl-3.5">
            <h2 className="text-xl font-bold">Your orders</h2>
            <Button variant="quiet" aria-label="Close" onClick={() => dialog.current?.close()}>
              <XIcon aria-hidden weight="bold" className="size-5" />
            </Button>
          </div>
          <OrderList
            orders={orders}
            group="orders-dialog"
            onPick={(order) => {
              dialog.current?.close();
              onPick(order);
            }}
          />
        </div>
      </dialog>
    </>
  );
}
