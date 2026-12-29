"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useDetail } from "@/client/queries";
import { ArrowDownIcon, ArrowLeftIcon } from "@/components/icons";
import type { Detail, DetailOrder } from "@/client/serialized";
import { canResolve, isPending } from "@/presentation/decision";
import { elapsed, formatDateTime } from "@/presentation/format";
import { QUEUE_TAB_LABELS, REQUEST_STATUS } from "@/presentation/labels";
import type { QueueTab } from "@/requests/queue";
import { LiveStatus } from "../live-status";
import { Avatar, Badge, Loading, Notice } from "../ui";
import { AgentTrace } from "./agent-trace";
import { DecisionPanel } from "./decision-panel";
import { AgentExplanation, Proposal } from "./proposal";
import { RelatedRequests } from "./related-requests";
import { VerifiedFacts } from "./verified-facts";

type OrdersById = Readonly<Record<number, DetailOrder>>;

const byId = (orders: DetailOrder[]): OrdersById =>
  Object.fromEntries(orders.map((order) => [order.id, order]));

/**
 * Polling updates the facts on screen, but not what the reviewer has read. So
 * remember each order as first shown, and only move on when they say so.
 */
function useSeenOrders(orders: DetailOrder[]) {
  const [seen, setSeen] = useState(() => byId(orders));
  const added = orders.filter((order) => !(order.id in seen));
  if (added.length > 0) setSeen({ ...seen, ...byId(added) });
  const acknowledge = (order: DetailOrder) =>
    setSeen((current) => ({ ...current, [order.id]: order }));
  return { seen, acknowledge };
}

const backText = (tab: QueueTab) => `Back to ${QUEUE_TAB_LABELS[tab].toLowerCase()}`;

function RequestHeader({ request, viewer, now, backTo }: { request: Detail; viewer: string; now: number; backTo: QueueTab }) {
  const needsDecision = request.actions.some(isPending) || canResolve(request);
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-3 pb-6">
      <Link
        href={`/review?tab=${backTo}`}
        aria-label={backText(backTo)}
        title={backText(backTo)}
        className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ox transition-colors hover:bg-pink"
      >
        <ArrowLeftIcon aria-hidden weight="bold" className="size-5" />
      </Link>
      <Avatar name={request.customer.name} className="size-12 text-base" />
      <div className="min-w-0 flex-1">
        <h1 className="text-lg leading-6 font-bold">{request.customer.name}</h1>
        <p className="text-sm text-muted">
          Sent {formatDateTime(request.createdAt)}, {elapsed(request.createdAt, now)} ago
          {request.handledBy && `. Handled by ${request.handledBy === viewer ? "you" : request.handledBy}`}
        </p>
      </div>
      <Badge label={REQUEST_STATUS[request.status]} />
      {/* On narrow screens the decision comes after the facts, so offer a way straight to it. */}
      {needsDecision && (
        <a
          href="#decision"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-pink font-bold text-ox lg:hidden"
        >
          Go to decision
          <ArrowDownIcon aria-hidden weight="bold" className="size-4" />
        </a>
      )}
    </header>
  );
}

function CustomerMessage({ request }: { request: Detail }) {
  return (
    <section aria-label="Customer's message" className="flex items-end gap-3 pb-8">
      <Avatar name={request.customer.name} className="size-9 text-xs" />
      <p className="max-w-[62ch] min-w-0 rounded-3xl rounded-bl-md bg-pink px-5 py-4 text-lg break-words whitespace-pre-wrap">
        {request.message}
      </p>
    </section>
  );
}

function RequestReview({ request, viewer, now, backTo, children }: {
  request: Detail;
  viewer: string;
  now: number;
  backTo: QueueTab;
  /** Any warning, which belongs at the top of the sheet. */
  children: ReactNode;
}) {
  const { seen, acknowledge } = useSeenOrders(request.orders);
  return (
    <div className="lg:grid lg:h-full lg:grid-cols-[minmax(0,1fr)_24.5rem]">
      <Sheet>
        {children}
        <RequestHeader request={request} viewer={viewer} now={now} backTo={backTo} />
        {/* Facts before the agent's explanation, so a persuasive one can't lead. */}
        <Proposal request={request} />
        <CustomerMessage request={request} />
        <RelatedRequests request={request} now={now} tab={backTo} />
        <VerifiedFacts request={request} now={now} />
        <AgentExplanation request={request} />
        <AgentTrace run={request.run} />
      </Sheet>
      <DecisionPanel request={request} viewer={viewer} seenOrders={seen} onAcknowledge={acknowledge} />
    </div>
  );
}

const Sheet = ({ children }: { children: ReactNode }) => (
  <div className="rounded-t-[1.75rem] bg-paper px-5 pt-4 pb-6 max-lg:mt-3 sm:px-9 lg:mt-3 lg:h-[calc(100%-0.75rem)] lg:overflow-y-auto">
    <div className="mx-auto max-w-[56rem]">{children}</div>
  </div>
);

const BackLink = ({ to }: { to: QueueTab }) => (
  <Link
    href={`/review?tab=${to}`}
    className="-ml-3 mb-3 inline-flex min-h-10 items-center gap-2 rounded-full px-3 font-bold text-muted transition-colors hover:bg-pink hover:text-ox pointer-coarse:min-h-11"
  >
    <ArrowLeftIcon aria-hidden weight="bold" className="size-4" />
    {backText(to)}
  </Link>
);

export function ReviewView({ requestId, viewer, backTo }: { requestId: string; viewer: string; backTo: QueueTab }) {
  const { data, updatedAt, isMissing, isFailing, hasFailedToLoad } = useDetail(requestId);

  if (data && !isMissing) {
    return (
      <RequestReview request={data} viewer={viewer} now={updatedAt} backTo={backTo}>
        <LiveStatus isFailing={isFailing} updatedAt={updatedAt} />
      </RequestReview>
    );
  }
  return (
    <Sheet>
      <BackLink to={backTo} />
      {isMissing && (
        <Notice tone="info" title="This request doesn't exist">
          The demo data may have been reset since you opened it.
        </Notice>
      )}
      {!isMissing && hasFailedToLoad && (
        <Notice tone="bad" title="Couldn't load this request">
          Trying again every few seconds.
        </Notice>
      )}
      {!isMissing && !hasFailedToLoad && <Loading label="Loading request" />}
    </Sheet>
  );
}
