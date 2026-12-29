"use client";

import { useId, useState } from "react";
import { apiErrorCode, type ApiErrorCode } from "@/client/api";
import { useCustomerRequests, useSubmitMessage } from "@/client/queries";
import type { CustomerRequestData } from "@/client/serialized";
import { formatDateTime, money } from "@/presentation/format";
import type { Label } from "@/presentation/labels";
import { LiveStatus } from "../live-status";
import { Badge, Button, Notice, Panel, Section, Skeleton } from "../ui";

interface OrderSummary {
  orderId: number;
  paidPence: number;
  items: { name: string; quantity: number }[];
}
type CustomerAction = CustomerRequestData["actions"][number];

const MAX_MESSAGE_LENGTH = 4000;

const OUTCOME: Record<CustomerAction["outcome"], Label> = {
  DONE: { text: "Done", tone: "good" },
  WITH_OUR_TEAM: { text: "With our team", tone: "waiting" },
  DECLINED: { text: "Not approved", tone: "bad" },
};

function actionText({ type, orderId, amountPence }: CustomerAction): string {
  if (type === "HANDOFF") return orderId === null ? "Help from our team" : `Help with order ${orderId}`;
  const order = orderId === null ? "an order we couldn't find" : `order ${orderId}`;
  const amount = amountPence === null ? null : money(amountPence);
  if (type === "REFUND") return amount ? `Refund ${amount} for ${order}` : `Refund for ${order}`;
  return amount ? `Cancel ${order} and refund ${amount}` : `Cancel ${order}`;
}

function submitProblem(code: ApiErrorCode): { title: string; body: string } {
  switch (code) {
    case "RATE_LIMITED":
      return { title: "Too many requests", body: "Wait a few minutes, then send it again. It wasn't sent." };
    case "VALIDATION_FAILED":
      return { title: "That message can't be sent", body: "Check it isn't empty or too long." };
    default:
      return {
        title: "We don't know if that was sent",
        body: "Look for it under Your requests before you send it again.",
      };
  }
}

function RequestForm() {
  const id = useId();
  const [message, setMessage] = useState("");
  const submit = useSubmitMessage();
  const problem = submit.isError ? submitProblem(apiErrorCode(submit.error)) : null;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate(message.trim(), { onSuccess: () => setMessage("") });
      }}
    >
      <label htmlFor={id} className="font-medium">
        How can we help?
      </label>
      <p id={`${id}-hint`} className="text-sm text-muted">
        Include the order number if you have it.
      </p>
      <textarea
        id={id}
        aria-describedby={`${id}-hint`}
        rows={4}
        required
        maxLength={MAX_MESSAGE_LENGTH}
        value={message}
        disabled={submit.isPending}
        onChange={(event) => setMessage(event.target.value)}
        className="mt-2 block w-full rounded-md border border-control bg-surface px-3 py-2"
      />
      <Button
        type="submit"
        variant="primary"
        className="mt-3"
        disabled={submit.isPending || message.trim() === ""}
      >
        {submit.isPending ? "Sending…" : "Send request"}
      </Button>
      <div role="status" className="mt-3 empty:hidden">
        {problem && (
          <Notice tone="bad" title={problem.title}>
            {problem.body}
          </Notice>
        )}
        {submit.isSuccess && message === "" && (
          <Notice tone="good" title="Request sent">
            Its progress is shown under Your requests.
          </Notice>
        )}
      </div>
    </form>
  );
}

function RequestItem({ request }: { request: CustomerRequestData }) {
  return (
    <li className="space-y-2 border-t border-line px-5 py-4 first:border-t-0 sm:px-6">
      <p className="text-sm text-muted">{formatDateTime(request.createdAt)}</p>
      <p className="max-w-[75ch] break-words whitespace-pre-wrap">{request.message}</p>
      {request.isAgentWorking && <p className="font-medium">Looking into it…</p>}
      <ul className="space-y-1">
        {request.actions.map((action, index) => (
          <li key={index} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{actionText(action)}</span>
            <Badge label={OUTCOME[action.outcome]} />
          </li>
        ))}
      </ul>
      {request.status === "FOLLOW_UP" && (
        <p className="text-sm">Our team is still working on this request.</p>
      )}
      {request.reply && (
        <div className="text-sm">
          {/* The reply is never updated, so it can disagree with a later decision. */}
          <p className="text-muted">Automatic reply, sent before any decision by our team:</p>
          <p className="max-w-[75ch] break-words whitespace-pre-wrap">{request.reply}</p>
        </div>
      )}
    </li>
  );
}

function RequestList() {
  const { data, updatedAt, isFailing, hasFailedToLoad } = useCustomerRequests();
  return (
    <section>
      <h2 className="mb-3 text-base font-semibold">Your requests</h2>
      {data && <LiveStatus isFailing={isFailing} updatedAt={updatedAt} />}
      <Panel>
        {!data && !hasFailedToLoad && <Skeleton rows={3} label="Loading your requests" />}
        {hasFailedToLoad && (
          <div className="p-6">
            <Notice tone="bad" title="Couldn't load your requests">
              Trying again every few seconds.
            </Notice>
          </div>
        )}
        {data?.length === 0 && <p className="px-6 py-8 text-muted">You haven&apos;t sent any requests yet.</p>}
        <ul>
          {data?.map((request) => (
            <RequestItem key={request.id} request={request} />
          ))}
        </ul>
      </Panel>
    </section>
  );
}

export function CustomerView({ orders }: { orders: OrderSummary[] }) {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Contact support</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <Panel>
          <Section title="New request">
            <RequestForm />
          </Section>
          <Section title="Your orders">
            <ul>
              {orders.map((order) => (
                <li key={order.orderId} className="flex justify-between gap-4 py-1 text-sm">
                  <span>
                    <span className="font-medium tabular-nums">{order.orderId}</span>{" "}
                    {order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
                  </span>
                  <span className="tabular-nums">{money(order.paidPence)}</span>
                </li>
              ))}
            </ul>
          </Section>
        </Panel>
        <RequestList />
      </div>
    </>
  );
}
