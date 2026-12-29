"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useQueue } from "@/client/queries";
import { QUEUE_TAB_LABELS } from "@/presentation/labels";
import { QUEUE_TAB_ORDER } from "@/presentation/queue-tabs";
import type { QueueTab } from "@/requests/queue";
import { useCurrentTab } from "./use-current-tab";

/** Not all tabs fit on a phone, so bring the open one into view. */
function useCurrentInView(current: QueueTab) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const tab = nav.current?.querySelector<HTMLElement>("[aria-current]")?.parentElement;
    if (tab) nav.current?.scrollTo({ left: tab.offsetLeft - (nav.current.clientWidth - tab.offsetWidth) / 2 });
  }, [current]);
  return nav;
}

export function QueueNav() {
  const current = useCurrentTab();
  const nav = useCurrentInView(current);
  // The open tab's own query, so showing the counts costs no extra polling.
  const counts = useQueue(current).data?.counts;
  const countFor: Partial<Record<QueueTab, number>> = {
    NEEDS_REVIEW: counts?.needsReview,
    FOLLOW_UP: counts?.followUp,
  };

  return (
    <nav
      ref={nav}
      aria-label="Queues"
      // The faded edges say that there's more to scroll to.
      className="relative overflow-x-auto [scrollbar-width:none] max-md:[mask-image:linear-gradient(to_right,transparent,#000_1.25rem,#000_calc(100%-2rem),transparent)]"
    >
      <ul className="flex w-max gap-1 p-1 max-lg:px-5 max-lg:pr-8 max-lg:sm:px-6">
        {QUEUE_TAB_ORDER.map((tab) => {
          const count = countFor[tab];
          return (
            <li key={tab}>
              <Link
                href={`/review?tab=${tab}`}
                aria-current={tab === current ? "page" : undefined}
                className="group relative flex min-h-10 items-center gap-2 rounded-full px-4 font-bold lg:max-xl:px-3 whitespace-nowrap text-ox-pale transition-colors hover:text-white focus-visible:outline-mustard aria-[current]:text-ox pointer-coarse:min-h-11"
              >
                {tab === current && (
                  <motion.span layoutId="queue-tab" className="absolute inset-0 rounded-full bg-pink" />
                )}
                <span className="relative">{QUEUE_TAB_LABELS[tab]}</span>
                {count !== undefined && (
                  <span className="relative min-w-6 rounded-full bg-ox-lift px-1.5 py-0.5 text-center text-sm text-white tabular-nums group-aria-[current]:bg-tomato">
                    {/* The key replays the entrance whenever the number changes. */}
                    <span key={count} className="inline-block animate-rise">
                      {count}
                    </span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
