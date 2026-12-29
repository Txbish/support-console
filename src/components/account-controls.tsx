"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import type { Account } from "@/auth/accounts";
import { signOut } from "@/client/api";
import { loadPage } from "@/client/load-page";
import { useSession } from "@/client/queries";
import { SignOutIcon } from "@/components/icons";
import { Avatar } from "./ui";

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

const ROLE: Record<Account["role"], string> = { reviewer: "Reviewer", customer: "Customer" };

/** For controls on the oxblood bar. */
export const BAR_BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 font-bold text-ox-pale transition-colors hover:bg-ox-lift hover:text-white focus-visible:outline-mustard disabled:opacity-50";

/** Who this screen acts as, and the way out. */
export function AccountControls({ account }: { account: Account }) {
  useReloadOnAccountChange(account);
  const leave = useMutation({
    mutationFn: signOut,
    onSuccess: () => loadPage("/"),
  });

  return (
    <div role="group" aria-label="Signed in as" className="flex min-w-0 items-center gap-2.5">
      <Avatar name={account.name} />
      <div className={leave.isError ? "min-w-0" : "min-w-0 max-sm:sr-only lg:max-xl:sr-only"}>
        <p className="truncate leading-5 font-bold text-white">{account.name}</p>
        <p className="text-xs text-ox-pale">{leave.isError ? "Couldn't sign out" : ROLE[account.role]}</p>
      </div>
      <button
        type="button"
        aria-label={leave.isError ? "Couldn't sign out, try again" : "Sign out"}
        title="Sign out"
        className={BAR_BUTTON}
        disabled={leave.isPending}
        onClick={() => leave.mutate()}
      >
        <SignOutIcon aria-hidden weight="bold" className="size-5" />
      </button>
    </div>
  );
}
