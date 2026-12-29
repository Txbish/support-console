import type { Metadata } from "next";
import { listOrders } from "@/agent/order-lookup";
import { requireRole } from "@/auth/require-role";
import { AppHeader } from "@/components/app-header";
import { CustomerView } from "@/components/customer/customer-view";
import { getDb } from "@/db";

export const metadata: Metadata = { title: "Your requests" };

export default async function RequestsPage() {
  const account = await requireRole("customer");
  const { orders } = await listOrders(getDb(), account.id);
  return (
    <>
      <AppHeader account={account} homeHref="/requests" />
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        {/* This list doesn't refresh, so it only gets facts that never change. */}
        <CustomerView
          orders={orders.map(({ orderId, paidPence, items }) => ({
            orderId,
            paidPence,
            items: items.map(({ name, quantity }) => ({ name, quantity })),
          }))}
        />
      </main>
    </>
  );
}
