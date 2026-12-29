"use client";

import { useQueue } from "@/client/queries";
import { ChatCircleTextIcon, CheckCircleIcon, ProhibitIcon, StackIcon, TrayIcon, type Icon } from "@/components/icons";
import { formatTime } from "@/presentation/format";
import { QUEUE_TAB_LABELS } from "@/presentation/labels";
import type { QueueTab } from "@/requests/queue";
import { LiveStatus } from "../live-status";
import { EmptyState, Loading, Notice } from "../ui";
import { QueueTable } from "./queue-table";

const DESCRIPTION: Record<QueueTab, string> = {
  NEEDS_REVIEW: "Waiting for a person to decide. Oldest first.",
  FOLLOW_UP: "Kept open because something still has to be done. Oldest first.",
  EXECUTED: "Refunds and cancellations that ran, automatically or after approval. Newest first.",
  REFUSED: "Proposals that broke a hard rule, so nobody can approve them. Newest first.",
  ALL: "Every request, newest first.",
};

const EMPTY: Record<QueueTab, { icon: Icon; title: string; body: string }> = {
  NEEDS_REVIEW: { icon: TrayIcon, title: "Nothing needs a decision", body: "New escalations appear here on their own." },
  FOLLOW_UP: {
    icon: ChatCircleTextIcon,
    title: "No follow-ups",
    body: "Requests land here when a reviewer keeps them open, or an approved action is blocked.",
  },
  EXECUTED: {
    icon: CheckCircleIcon,
    title: "Nothing has been executed yet",
    body: "Refunds and cancellations appear here once they run.",
  },
  REFUSED: {
    icon: ProhibitIcon,
    title: "Nothing has been refused",
    body: "Actions that break a hard rule, such as a second refund, appear here.",
  },
  ALL: { icon: StackIcon, title: "No requests yet", body: "Sign in as a customer to send one." },
};

export function QueueView({ tab }: { tab: QueueTab }) {
  const { data, updatedAt, isFailing, hasFailedToLoad } = useQueue(tab);
  return (
    <div className="mx-auto max-w-[100rem] px-3 pt-7 pb-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-2 pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.04em] text-ox">{QUEUE_TAB_LABELS[tab]}</h1>
          <p className="mt-1.5 text-lg text-muted">{DESCRIPTION[tab]}</p>
        </div>
        {data && <p className="text-sm text-muted tabular-nums">Updated {formatTime(updatedAt)}</p>}
      </div>
      {data && <LiveStatus isFailing={isFailing} updatedAt={updatedAt} />}
      {hasFailedToLoad ? (
        <Notice tone="bad" title="Couldn't load the queue">
          Trying again every few seconds.
        </Notice>
      ) : (
        <div className="@container rounded-[1.75rem] bg-paper">
          {!data && <Loading label="Loading requests" />}
          {data?.requests.length === 0 && (
            <EmptyState icon={EMPTY[tab].icon} title={EMPTY[tab].title}>
              {EMPTY[tab].body}
            </EmptyState>
          )}
          {data && data.requests.length > 0 && <QueueTable tab={tab} requests={data.requests} now={updatedAt} />}
        </div>
      )}
    </div>
  );
}
