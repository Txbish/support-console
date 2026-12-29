"use client";

import Link from "next/link";
import { useQueue } from "@/client/queries";
import type { QueueData, QueueRow } from "@/client/serialized";
import { elapsed } from "@/presentation/format";
import {
  actionStatus,
  actionTitle,
  codeText,
  escalationReasons,
  QUEUE_TAB_LABELS,
  REQUEST_STATUS,
  type ActionSummary,
} from "@/presentation/labels";
import type { QueueTab } from "@/requests/queue";
import { LiveStatus } from "../live-status";
import { Badge, Notice, Panel, Skeleton } from "../ui";

const TABS = Object.keys(QUEUE_TAB_LABELS) as QueueTab[];

const EMPTY: Record<QueueTab, string> = {
  NEEDS_REVIEW: "Nothing needs a decision. New escalations appear here on their own.",
  FOLLOW_UP: "No follow-ups. Requests land here when a reviewer keeps them open, or an approved action is blocked.",
  EXECUTED: "Nothing has been executed yet.",
  REFUSED: "Nothing has been refused. Actions that break a hard rule, such as a second refund, appear here.",
  ALL: "No requests yet. Sign in as a customer to send one.",
};

function Tabs({ current, counts }: { current: QueueTab; counts?: QueueData["counts"] }) {
  const countFor = (tab: QueueTab) =>
    tab === "NEEDS_REVIEW" ? counts?.needsReview : tab === "FOLLOW_UP" ? counts?.followUp : undefined;
  return (
    <nav aria-label="Queue" className="flex flex-wrap gap-1 border-b border-line px-3 pt-2">
      {TABS.map((tab) => {
        const count = countFor(tab);
        return (
          <Link
            key={tab}
            href={`/review?tab=${tab}`}
            aria-current={tab === current ? "page" : undefined}
            className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted hover:text-ink aria-[current]:border-accent aria-[current]:text-ink"
          >
            {QUEUE_TAB_LABELS[tab]}
            {count !== undefined && <span className="ml-1.5 tabular-nums">({count})</span>}
          </Link>
        );
      })}
    </nav>
  );
}

function ActionLine({ action }: { action: ActionSummary }) {
  const reasons = escalationReasons(action);
  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">{actionTitle(action)}</span>
        <Badge label={actionStatus(action)} />
      </p>
      {action.errorCode && <p className="mt-0.5 text-sm">{codeText(action.errorCode)}</p>}
      {/* A handoff's title already gives its reason. */}
      {action.type !== "HANDOFF" && reasons.length > 0 && (
        <ul className="mt-0.5 list-disc pl-5 text-sm">
          {reasons.map((reason) => (
            <li key={reason.text}>{reason.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ request, now }: { request: QueueRow; now: number }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <Link
        href={`/review/${request.id}`}
        className="grid gap-x-6 gap-y-2 px-5 py-4 hover:bg-accent-soft focus-visible:-outline-offset-2 sm:grid-cols-[10rem_1fr] sm:px-6"
      >
        <div className="text-sm">
          <p className="font-medium">{request.customerName}</p>
          <p className="text-muted tabular-nums">{elapsed(request.createdAt, now)} ago</p>
          <p className="text-muted">{REQUEST_STATUS[request.status].text}</p>
        </div>
        <div className="min-w-0 space-y-2">
          {request.actions.map((action) => (
            <ActionLine key={action.id} action={action} />
          ))}
          {request.runStatus === "PROCESSING" && <p className="font-medium">Agent is working on this</p>}
          <p className="line-clamp-2 max-w-[75ch] text-sm break-words text-muted">
            Customer wrote: {request.message}
          </p>
        </div>
      </Link>
    </li>
  );
}

export function QueueView({ tab }: { tab: QueueTab }) {
  const { data, updatedAt, isFailing, hasFailedToLoad } = useQueue(tab);
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Support requests</h1>
      {data && <LiveStatus isFailing={isFailing} updatedAt={updatedAt} />}
      <Panel>
        <Tabs current={tab} counts={data?.counts} />
        {!data && !hasFailedToLoad && <Skeleton rows={4} label="Loading requests" />}
        {hasFailedToLoad && (
          <div className="p-6">
            <Notice tone="bad" title="Couldn't load the queue">
              Trying again every few seconds.
            </Notice>
          </div>
        )}
        {data?.requests.length === 0 && <p className="px-6 py-10 text-muted">{EMPTY[tab]}</p>}
        <ul>
          {data?.requests.map((request) => (
            <Row key={request.id} request={request} now={updatedAt} />
          ))}
        </ul>
      </Panel>
    </>
  );
}
