import type { ReactNode } from "react";
import type { Account } from "@/auth/accounts";
import { AccountControls } from "../account-controls";
import { Brand } from "../brand";
import { QueueNav } from "./queue-nav";
import { ResetDemo } from "./reset-demo";
import { ReviewWorkspace } from "./review-workspace";

/** On wide screens the bar stays put and each area below it scrolls by itself. */
export const ReviewerShell = ({ account, children }: { account: Account; children: ReactNode }) => (
  <div className="flex min-h-dvh flex-col lg:h-dvh">
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 xl:gap-x-8 bg-ox px-4 py-3 sm:px-6">
      <Brand href="/review" />
      <div className="min-w-0 max-lg:order-last max-lg:-mx-4 max-lg:basis-[calc(100%+2rem)] max-lg:sm:-mx-6 max-lg:sm:basis-[calc(100%+3rem)] lg:flex-1">
        <QueueNav />
      </div>
      <div className="ml-auto flex items-center gap-2">
        <ResetDemo />
        <AccountControls account={account} />
      </div>
    </header>
    <ReviewWorkspace>{children}</ReviewWorkspace>
  </div>
);
