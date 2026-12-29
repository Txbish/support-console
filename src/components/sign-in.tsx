"use client";

import { useMutation } from "@tanstack/react-query";
import type { Account } from "@/auth/accounts";
import { signIn } from "@/client/api";
import { loadPage } from "@/client/load-page";
import { Button, Notice, Panel, Section } from "./ui";

export function SignIn({ reviewers, customers }: { reviewers: Account[]; customers: Account[] }) {
  const enter = useMutation({
    mutationFn: signIn,
    onSuccess: ({ account }) =>
      loadPage(account?.role === "reviewer" ? "/review" : "/requests"),
  });
  const isBusy = enter.isPending || enter.isSuccess;

  const choices = (accounts: Account[]) => (
    <div className="mt-3 flex flex-wrap gap-2">
      {accounts.map((account) => (
        <Button key={account.id} disabled={isBusy} onClick={() => enter.mutate(account)}>
          {account.name}
        </Button>
      ))}
    </div>
  );

  return (
    <Panel>
      <Section title="Reviewers">
        <p className="text-muted">See what the agent did, and approve or reject what it escalated.</p>
        {choices(reviewers)}
      </Section>
      <Section title="Customers">
        <p className="text-muted">Send a support request and see how it ends.</p>
        {choices(customers)}
      </Section>
      <div role="alert">
        {enter.isError && (
          <div className="px-6 pb-5">
            <Notice tone="bad" title="Couldn't sign in">
              Check your connection and try again.
            </Notice>
          </div>
        )}
      </div>
    </Panel>
  );
}
