import type { Metadata } from "next";
import { listOrders } from "@/agent/order-lookup";
import { requireRole } from "@/auth/require-role";
import { CustomerView } from "@/components/customer/customer-view";
import { getDb } from "@/db";

export const metadata: Metadata = { title: "Support" };

export default async function RequestsPage() {
  const account = await requireRole("customer");
  const { orders } = await listOrders(getDb(), account.id);
  return <CustomerView account={account} initialOrders={orders} />;
}
