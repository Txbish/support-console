"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import type { Account } from "@/auth/accounts";
import { signOut } from "@/client/api";
import { loadPage } from "@/client/load-page";
import { useSession } from "@/client/queries";
import { Button } from "./ui";

/**
 * Tabs share one sign-in, so another tab can change who this one acts as.
 * Reload, or a decision could be recorded under a name that isn't on screen.
 */
function useReloadOnAccountChange(account: Account) {
  const { data } = useSession();
  const current = data && (data.account?.id ?? null);
  useEffect(() => {
    if (current !== undefined && current !== account.id) loadPage("/");
  }, [current, account.id]);
}

export function AppHeader({
  account,
  homeHref,
  children,
}: {
  account: Account;
  homeHref: "/review" | "/requests";
  children?: ReactNode;
}) {
  useReloadOnAccountChange(account);
  const leave = useMutation({
    mutationFn: signOut,
    onSuccess: () => loadPage("/"),
  });

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:px-6">
        <Link href={homeHref} className="mr-auto rounded font-semibold">
          Support Operations Console
        </Link>
        {children}
        <span className="text-sm">
          {account.name} <span className="text-muted">({account.role})</span>
        </span>
        <Button variant="quiet" disabled={leave.isPending} onClick={() => leave.mutate()}>
          {leave.isError ? "Couldn't sign out, try again" : "Sign out"}
        </Button>
      </div>
    </header>
  );
}
