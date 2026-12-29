"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { apiErrorCode, type ReviewCommand } from "@/client/api";
import { useQueue, useReviewDecision } from "@/client/queries";
import type { Detail, DetailAction, DetailOrder } from "@/client/serialized";
import {
  canResolve,
  describeReply,
  isPending,
  isReviewable,
  reviewedLine,
  type Notice as Message,
} from "@/presentation/decision";
import type { ErrorCode } from "@/domain/codes";
import { formatDateTime } from "@/presentation/format";
import { actionStatus, actionTitle, REQUEST_STATUS } from "@/presentation/labels";
import { Badge, Notice } from "../ui";
import { DecideAction } from "./decide-action";
import { NoteForm, type NoteChoice } from "./note-form";

type Decision = ReturnType<typeof useReviewDecision>;
type ResolveOutcome = Extract<ReviewCommand, { kind: "resolve" }>["outcome"];

function ActionOutcome({ action, viewer }: { action: DetailAction; viewer: string }) {
  return (
    <div className="text-sm">
      <p className="font-medium">{actionTitle(action)}</p>
      <Badge label={actionStatus(action)} />
      {action.reviewedBy && <p className="mt-0.5">{reviewedLine(action, viewer)}</p>}
    </div>
  );
}

/** An action's outcome and its request's are separate things, so show both. */
function CurrentState({ request, viewer }: { request: Detail; viewer: string }) {
  return (
    <div role="status" className="space-y-3 text-sm">
      {request.actions.filter((action) => !isReviewable(action)).map((action) => (
        <ActionOutcome key={action.id} action={action} viewer={viewer} />
      ))}
      <div>
        <p className="font-medium">Customer&apos;s request</p>
        <Badge label={REQUEST_STATUS[request.status]} />
        {request.handledBy && (
          <p className="mt-0.5">
            Last updated by {request.handledBy === viewer ? "you" : request.handledBy}
            {request.finishedAt && ` on ${formatDateTime(request.finishedAt)}`}
          </p>
        )}
        {request.outcomeNote && <p className="mt-0.5 break-words whitespace-pre-wrap">Note: {request.outcomeNote}</p>}
      </div>
    </div>
  );
}

const RESOLVE_CHOICES: readonly NoteChoice<ResolveOutcome>[] = [
  { outcome: "RESOLVED", label: "Mark request resolved" },
  { outcome: "FOLLOW_UP", label: "Keep for follow-up" },
  { outcome: "CLOSED", label: "Close without resolving" },
];

function ResolveRequest({ request, decision }: { request: Detail; decision: Decision }) {
  const { id: requestId, status } = request;
  if (status !== "OPEN" && status !== "FOLLOW_UP") return null;
  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold">Settle this request</h3>
        <p className="text-sm text-muted">There is nothing here to approve. This only records what you did.</p>
      </div>
      <NoteForm
        // A note written for one status shouldn't carry over to the next.
        key={status}
        label="What did you do, or what happens next?"
        choices={RESOLVE_CHOICES.filter((choice) => choice.outcome !== status)}
        isBusy={decision.isPending}
        onSubmit={(outcome, note) =>
          decision.mutate({ kind: "resolve", requestId, note, outcome, expectedStatus: status })
        }
      />
    </div>
  );
}

/** Whether the thing a lost reply was about is still undecided. */
const isUndecided = (command: ReviewCommand, request: Detail) =>
  command.kind === "resolve"
    ? request.status === command.expectedStatus
    : request.actions.some((action) => action.id === command.actionId && isPending(action));

/** Some answers tell the reviewer to do something. Drop those once it no longer applies. */
function isOutdated(code: ErrorCode, command: ReviewCommand, request: Detail): boolean {
  if (code === "STALE_ORDER_VERSION") return !isUndecided(command, request);
  return code === "REQUEST_AWAITING_DECISION" && canResolve(request);
}

function messageFor(decision: Decision, request: Detail, viewer: string): Message | null {
  const { data: reply, error, variables: command } = decision;
  if (!command) return null;
  if (reply && !reply.ok && isOutdated(reply.code, command, request)) return null;
  if (reply) return describeReply(command, reply, viewer);
  // Once the real state arrives, it answers the question better than this can.
  if (!error || apiErrorCode(error) !== "NO_RESPONSE" || !isUndecided(command, request)) return null;
  return {
    tone: "info",
    title: "We don't know if that was saved",
    body: "The server didn't confirm it. This page keeps checking and will show the result. Trying again is safe: it can't run twice.",
  };
}

function DecisionMessage({ message }: { message: Message | null }) {
  const container = useRef<HTMLDivElement>(null);
  const title = message?.title;
  // The button that was clicked is often gone by now, so move focus to the result.
  useEffect(() => {
    if (title) container.current?.focus();
  }, [title]);
  if (!message) return null;
  return (
    <div ref={container} tabIndex={-1} data-testid="decision-message" className="rounded-md">
      <Notice tone={message.tone} title={message.title}>
        {message.body}
      </Notice>
    </div>
  );
}

function NextRequest({ currentId }: { currentId: string }) {
  const { data } = useQueue("NEEDS_REVIEW");
  const next = data?.requests.find((request) => request.id !== currentId);
  if (!data) return null;
  return (
    <p className="text-sm">
      {next ? (
        <Link href={`/review/${next.id}`} className="font-medium text-accent underline underline-offset-4">
          Next request waiting: {next.customerName}
        </Link>
      ) : (
        "Nothing else is waiting for a decision."
      )}
    </p>
  );
}

export function DecisionPanel({
  request,
  viewer,
  seenOrders,
  onAcknowledge,
}: {
  request: Detail;
  viewer: string;
  seenOrders: Readonly<Record<number, DetailOrder>>;
  onAcknowledge: (order: DetailOrder) => void;
}) {
  const decision = useReviewDecision(request.id);
  const pending = request.actions.filter(isPending);
  const several = request.actions.filter(isReviewable).length > 1;
  const needsSettling = canResolve(request);

  return (
    <aside aria-label="Decision" className="space-y-5 rounded-lg border border-line bg-surface p-5 lg:sticky lg:top-4">
      <h2 className="text-base font-semibold">
        {pending.length > 0 || needsSettling ? "Your decision" : "Current state"}
      </h2>
      {request.actions.filter(isReviewable).map((action) => {
        const order = request.orders.find(({ id }) => id === action.orderId);
        const seen = order && seenOrders[order.id];
        return (
          // A decided action keeps its place and height. Otherwise the next Approve
          // button could slide under a click meant for this one.
          <div key={action.id} role="group" aria-label={actionTitle(action)} className={several ? "min-h-44" : ""}>
            {isPending(action) && order && seen ? (
              <DecideAction
                request={request}
                action={action}
                order={order}
                seen={seen}
                isBusy={decision.isPending}
                onDecide={decision.mutate}
                onAcknowledge={(checked) => {
                  decision.reset();
                  onAcknowledge(checked);
                }}
              />
            ) : (
              <div role="status">
                <ActionOutcome action={action} viewer={viewer} />
              </div>
            )}
          </div>
        );
      })}
      <DecisionMessage message={messageFor(decision, request, viewer)} />
      {needsSettling && <ResolveRequest request={request} decision={decision} />}
      <CurrentState request={request} viewer={viewer} />
      {pending.length === 0 && !needsSettling && <NextRequest currentId={request.id} />}
    </aside>
  );
}
