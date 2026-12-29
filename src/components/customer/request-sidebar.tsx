"use client";

import type { CustomerRequestData } from "@/client/serialized";
import { PlusIcon } from "@/components/icons";
import { isTracked, requestLabel, type OrderSummary } from "@/presentation/customer";
import { Badge, Button } from "../ui";
import { turnId } from "./conversation";
import { OrderList } from "./order-list";

const ROW = "block w-full rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-pink-deep";

function RequestLink({ request }: { request: CustomerRequestData }) {
  const label = requestLabel(request);
  return (
    <a href={`#${turnId(request.id)}`} className={ROW}>
      <span className="line-clamp-2 font-bold">{request.message}</span>
      <span className="mt-2 block">
        {label && <Badge label={label} />}
      </span>
    </a>
  );
}

export function RequestSidebar({ requests, orders, onNew, onPickOrder }: {
  requests: CustomerRequestData[];
  orders: OrderSummary[];
  onNew: () => void;
  onPickOrder: (order: OrderSummary) => void;
}) {
  const tracked = requests.filter(isTracked);
  return (
    <aside aria-label="Requests and orders" className="flex flex-col gap-7 overflow-y-auto px-3 py-5 max-lg:hidden">
      <Button variant="primary" size="lg" className="shrink-0" onClick={onNew}>
        <PlusIcon aria-hidden weight="bold" className="size-5" />
        New request
      </Button>
      {tracked.length > 0 && (
        <nav aria-labelledby="past-requests">
          <h2 id="past-requests" className="px-3.5 pb-1.5 text-sm text-muted">
            Your requests
          </h2>
          <ul className="space-y-0.5">
            {tracked.map((request) => (
              <li key={request.id}>
                <RequestLink request={request} />
              </li>
            ))}
          </ul>
        </nav>
      )}
      <section>
        <h2 className="px-3.5 pb-1.5 text-sm text-muted">Your orders</h2>
        <OrderList orders={orders} group="orders" onPick={onPickOrder} />
      </section>
    </aside>
  );
}
