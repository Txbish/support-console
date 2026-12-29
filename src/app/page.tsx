import { redirect } from "next/navigation";
import { listAccounts } from "@/auth/accounts";
import { readAccount } from "@/auth/session";
import { SignIn } from "@/components/sign-in";
import { StandalonePage } from "@/components/standalone-page";
import { getDb } from "@/db";

export default async function Home() {
  const account = await readAccount();
  if (account) redirect(account.role === "reviewer" ? "/review" : "/requests");

  const [reviewers, customers] = await Promise.all([
    listAccounts(getDb(), "reviewer"),
    listAccounts(getDb(), "customer"),
  ]);
  return (
    <StandalonePage
      title="Sign in"
      description="Pick a demo account. Tabs share one sign-in, so to be two people at once, use a second browser or a private window."
    >
      <SignIn reviewers={reviewers} customers={customers} />
    </StandalonePage>
  );
}
