"use client";

import { useMutation } from "@tanstack/react-query";
import { InlineLoader } from "generative-loaders";
import type { Account } from "@/auth/accounts";
import { signIn } from "@/client/api";
import { loadPage } from "@/client/load-page";
import { ArrowRightIcon } from "@/components/icons";
import { Avatar, Notice } from "./ui";

export function SignIn({ reviewers, customers }: { reviewers: Account[]; customers: Account[] }) {
  const enter = useMutation({
    mutationFn: signIn,
    onSuccess: ({ account }) => loadPage(account?.role === "reviewer" ? "/review" : "/requests"),
  });
  const isBusy = enter.isPending || enter.isSuccess;

  const choices = (title: string, description: string, accounts: Account[]) => (
    <section className="border-t-2 border-dashed border-line-strong py-5">
      <h2 className="text-lg font-bold tracking-[-0.01em]">{title}</h2>
      <p className="mb-2.5 text-sm text-muted">{description}</p>
      <ul className="-mx-3">
        {accounts.map((account) => {
          const isEntering = isBusy && enter.variables?.id === account.id;
          return (
            <li key={account.id}>
              <button
                type="button"
                disabled={isBusy}
                aria-busy={isEntering || undefined}
                onClick={() => enter.mutate(account)}
                className="group flex min-h-13 w-full items-center gap-3 rounded-2xl px-3 text-left text-lg font-bold transition-[background-color,color,opacity] duration-200 enabled:hover:bg-ox enabled:hover:text-white disabled:not-aria-busy:opacity-50"
              >
                <Avatar name={account.name} className="size-9 text-xs" />
                {account.name}
                {/* The dots that lead across a receipt to the price. */}
                <span aria-hidden className="mt-2 flex-1 border-b-2 border-dotted border-line-strong" />
                {isEntering ? (
                  <InlineLoader variant="domino" color="var(--color-tomato)" />
                ) : (
                  <ArrowRightIcon
                    aria-hidden
                    weight="bold"
                    className="size-5 text-tomato transition-transform duration-300 ease-spring group-enabled:group-hover:translate-x-1 group-enabled:group-hover:text-mustard"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <>
      <div role="alert" className="empty:hidden">
        {enter.isError && (
          <div className="pb-6">
            <Notice tone="bad" title="Couldn't sign in">
              Check your connection and try again.
            </Notice>
          </div>
        )}
      </div>
      {choices("Reviewers", "See what the agent did, and approve or reject what it escalated.", reviewers)}
      {choices("Customers", "Send a support request and see how it ends.", customers)}
    </>
  );
}
