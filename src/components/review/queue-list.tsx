"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useQueue } from "@/client/queries";
import type { QueueRow } from "@/client/serialized";
import { elapsed, formatTime, money } from "@/presentation/format";
import { actionName, actionTitle, ANSWERED, isAnswered, QUEUE_TAB_LABELS } from "@/presentation/labels";
import { isWaitingTab } from "@/presentation/queue-tabs";
import type { QueueTab } from "@/requests/queue";
import { Avatar } from "../ui";
import { useCurrentTab } from "./use-current-tab";

/** Amounts aren't added up, because each action gets a decision of its own. */
function summary(request: QueueRow): { text: string; amount: string | null } {
  const { actions } = request;
  const [action, ...others] = actions;
  if (!action) return { text: isAnswered(request) ? ANSWERED.text : "No proposal yet", amount: null };
  if (others.length > 0) return { text: `${actions.length} actions`, amount: null };
  return { text: actionName(action), amount: action.amountPence === null ? null : money(action.amountPence) };
}

function ListRow({ request, tab, isCurrent, now }: { request: QueueRow; tab: QueueTab; isCurrent: boolean; now: number }) {
  const { text, amount } = summary(request);
  return (
    // Keeps its identity when the order changes, so it slides instead of jumping.
    <motion.li layout="position" exit={{ opacity: 0, x: -40 }}>
      <Link
        href={`/review/${request.id}?tab=${tab}`}
        aria-current={isCurrent ? "true" : undefined}
        aria-label={[request.customerName, ...request.actions.map(actionTitle)].join(": ")}
        className="relative grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl px-3 py-3 transition-colors hover:bg-pink-deep"
      >
        {isCurrent && <motion.span layoutId="open-request" className="absolute inset-0 rounded-2xl bg-paper" />}
        <Avatar name={request.customerName} className="relative row-span-2 size-10 text-sm" />
        <span className="relative truncate font-bold">{request.customerName}</span>
        <span className="relative text-right font-bold tabular-nums">{amount}</span>
        <span className="relative truncate text-sm text-muted">{text}</span>
        <span className="relative text-right text-sm text-muted tabular-nums">{elapsed(request.createdAt, now)}</span>
      </Link>
    </motion.li>
  );
}

export function QueueList({ currentId }: { currentId: string }) {
  const tab = useCurrentTab();
  const { data, updatedAt, isFailing, hasFailedToLoad } = useQueue(tab);
  return (
    <section aria-label={`${QUEUE_TAB_LABELS[tab]} list`} className="overflow-y-auto px-3 py-5 max-xl:hidden">
      <p className="flex items-baseline justify-between px-3 pb-3">
        <span className="font-bold">
          {data || hasFailedToLoad ? QUEUE_TAB_LABELS[tab] : "Loading"}
        </span>
        <span className="text-sm text-muted">{isWaitingTab(tab) ? "Oldest first" : "Newest first"}</span>
      </p>
      {isFailing && (
        <p className="px-3 pb-3 text-sm font-bold text-crimson">
          {data ? `Not updating. This is how it stood at ${formatTime(updatedAt)}.` : "Couldn't load this list. Trying again."}
        </p>
      )}
      <ul className="space-y-1">
        <AnimatePresence initial={false}>
          {data?.requests.map((request) => (
            <ListRow key={request.id} request={request} tab={tab} isCurrent={request.id === currentId} now={updatedAt} />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}
