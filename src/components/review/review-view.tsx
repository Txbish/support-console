"use client";

import Link from "next/link";
import { useState } from "react";
import { useDetail } from "@/client/queries";
import type { Detail, DetailOrder } from "@/client/serialized";
import { elapsed, formatDateTime } from "@/presentation/format";
import { LiveStatus } from "../live-status";
import { Notice, Panel, Section, Skeleton } from "../ui";
import { AgentTrace } from "./agent-trace";
import { DecisionPanel } from "./decision-panel";
import { AgentExplanation, Proposal, VerifiedFacts } from "./request-facts";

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

function RequestReview({ request, viewer, now }: { request: Detail; viewer: string; now: number }) {
  const { seen, acknowledge } = useSeenOrders(request.orders);
  return (
    <>
      <h1 className="text-xl font-semibold">Request from {request.customer.name}</h1>
      <p className="mb-4 text-muted">
        Sent {formatDateTime(request.createdAt)}, {elapsed(request.createdAt, now)} ago
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Facts before the agent's explanation, so a persuasive one can't lead. */}
        <Panel>
          <Proposal request={request} viewer={viewer} />
          <Section title="What the customer wrote">
            <p className="max-w-[75ch] break-words whitespace-pre-wrap">{request.message}</p>
          </Section>
          <VerifiedFacts request={request} now={now} />
          <AgentExplanation request={request} />
          <AgentTrace run={request.run} />
        </Panel>
        <DecisionPanel request={request} viewer={viewer} seenOrders={seen} onAcknowledge={acknowledge} />
      </div>
    </>
  );
}

export function ReviewView({ requestId, viewer }: { requestId: string; viewer: string }) {
  const { data, updatedAt, isMissing, isFailing, hasFailedToLoad } = useDetail(requestId);

  return (
    <>
      <Link href="/review" className="mb-3 inline-block text-sm text-accent underline underline-offset-4">
        Back to queue
      </Link>
      {!data && !hasFailedToLoad && (
        <Panel>
          <Skeleton rows={5} label="Loading request" />
        </Panel>
      )}
      {isMissing && (
        <Notice tone="info" title="This request doesn't exist">
          The demo data may have been reset since you opened it.
        </Notice>
      )}
      {hasFailedToLoad && !isMissing && (
        <Notice tone="bad" title="Couldn't load this request">
          Trying again every few seconds.
        </Notice>
      )}
      {data && !isMissing && (
        <>
          <LiveStatus isFailing={isFailing} updatedAt={updatedAt} />
          <RequestReview request={data} viewer={viewer} now={updatedAt} />
        </>
      )}
    </>
  );
}
