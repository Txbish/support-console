import { redirect } from "next/navigation";
import { listAccounts } from "@/auth/accounts";
import { readAccount } from "@/auth/session";
import { SignIn } from "@/components/sign-in";
import { getDb } from "@/db";

export default async function Home() {
  const account = await readAccount();
  if (account) redirect(account.role === "reviewer" ? "/review" : "/requests");

  const [reviewers, customers] = await Promise.all([
    listAccounts(getDb(), "reviewer"),
    listAccounts(getDb(), "customer"),
  ]);
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Support Operations Console</h1>
      <p className="mt-2 mb-6 text-muted">
        Pick a demo account. Tabs share one sign-in, so to be two people at once, use a second browser
        or a private window.
      </p>
      <SignIn reviewers={reviewers} customers={customers} />
    </main>
  );
}
