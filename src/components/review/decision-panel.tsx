"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { apiErrorCode, type ReviewCommand } from "@/client/api";
import { useQueue, useReviewDecision } from "@/client/queries";
import type { Detail, DetailAction, DetailOrder } from "@/client/serialized";
import { ArrowRightIcon } from "@/components/icons";
import {
  canResolve,
  describeReply,
  isPending,
  isReviewable,
  reviewedLine,
  updateText,
  type Notice as Message,
} from "@/presentation/decision";
import type { ErrorCode } from "@/domain/codes";
import { formatDateTime } from "@/presentation/format";
import { actionStatus, actionTitle, REQUEST_STATUS } from "@/presentation/labels";
import { ReceiptSlot } from "../receipt";
import { Avatar, Badge, Notice } from "../ui";
import { ActionReceipt, stampFor } from "./action-receipt";
import { DECIDE_HEIGHT, DecideAction } from "./decide-action";
import { NoteForm, type NoteChoice } from "./note-form";

type Decision = ReturnType<typeof useReviewDecision>;
/** The decision the server hasn't answered yet. */
const sendingCommand = (decision: Decision): ReviewCommand | null =>
  decision.isPending ? decision.variables : null;

type ResolveOutcome = Extract<ReviewCommand, { kind: "resolve" }>["outcome"];

const Note = ({ text, about = "Note" }: { text: string; about?: string }) => (
  <p className="rounded-2xl bg-paper px-4 py-3 break-words whitespace-pre-wrap">{about}: {text}</p>
);

function ActionOutcome({ action, viewer }: { action: DetailAction; viewer: string }) {
  return (
    <div className="space-y-3">
      {/* The stamp already shows this, but only to people who can see it. */}
      <div className={stampFor(action) ? "sr-only" : ""}>
        <Badge label={actionStatus(action)} />
      </div>
      {action.reviewedBy && (
        <div className="flex items-center gap-3">
          <Avatar name={action.reviewedBy} />
          <p className="min-w-0 font-bold">{reviewedLine(action, viewer)}</p>
        </div>
      )}
    </div>
  );
}

/** An action's outcome and its request's are separate things, so this is only the second. */
function RequestState({ request, viewer }: { request: Detail; viewer: string }) {
  return (
    <div role="status" className="space-y-3 border-t-2 border-pink-deep pt-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold">Customer&apos;s request</p>
          <Badge label={REQUEST_STATUS[request.status]} />
        </div>
        {request.status === "CLOSED" && <p>It ended without what the customer asked for.</p>}
        {request.handledBy && (
          <p className="text-muted">
            Last updated by {request.handledBy === viewer ? "you" : request.handledBy}
            {request.finishedAt && ` on ${formatDateTime(request.finishedAt)}`}
          </p>
        )}
        {/* From before notes had a history. A rejection's note is already shown with its action. */}
        {request.outcomeNote && request.updates.length === 0 && !request.actions.some(({ reviewNote }) => reviewNote === request.outcomeNote) && (
          <Note text={request.outcomeNote} />
        )}
    </div>
  );
}

/** Oldest first, so it reads as a history. Notes on an action are shown with that action. */
function UpdateHistory({ request, viewer }: { request: Detail; viewer: string }) {
  if (request.updates.length === 0) return null;
  return (
    <section aria-labelledby="request-notes" className="space-y-3">
      <h3 id="request-notes" className="text-lg font-bold">Notes on this request</h3>
      <ol className="space-y-2">
        {request.updates.map(({ id, reviewer, status, note, createdAt }) => (
          <li key={id} className="rounded-2xl bg-paper px-4 py-3">
            <p className="text-sm text-muted">
              {updateText(status)} by {reviewer === viewer ? "you" : reviewer} on {formatDateTime(createdAt)}
            </p>
            <p className="mt-0.5 break-words whitespace-pre-wrap">{note}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const RESOLVE_CHOICES: readonly NoteChoice<ResolveOutcome>[] = [
  { outcome: "RESOLVED", label: "Mark resolved", variant: "primary" },
  { outcome: "FOLLOW_UP", label: "Keep open for follow-up" },
  { outcome: "CLOSED", label: "Close request" },
];

function ResolveRequest({ request, decision }: { request: Detail; decision: Decision }) {
  const { id: requestId, status } = request;
  const sending = sendingCommand(decision);
  if (status !== "OPEN" && status !== "FOLLOW_UP") return null;
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-lg font-bold">Settle this request</h3>
        <p className="mt-0.5 text-muted">There is nothing here to approve. This only records what you did.</p>
      </div>
      <NoteForm
        // A note written for one status shouldn't carry over to the next.
        key={status}
        label="What did you do, or what happens next?"
        choices={RESOLVE_CHOICES.filter((choice) => choice.outcome !== status)}
        isBusy={sending !== null}
        submitting={sending?.kind === "resolve" ? sending.outcome : null}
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
    <div ref={container} tabIndex={-1} data-testid="decision-message" className="rounded-2xl">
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
    <div>
      {next ? (
        <Link
          href={`/review/${next.id}`}
          className="group flex min-h-15 items-center justify-between gap-3 rounded-[1.125rem] bg-ox px-5 py-2 text-lg font-bold text-white transition-colors hover:bg-ox-lift"
        >
          <span className="min-w-0 truncate">Next: {next.customerName}</span>
          <ArrowRightIcon aria-hidden weight="bold" className="size-5 shrink-0 transition-transform duration-300 ease-spring group-hover:translate-x-1" />
        </Link>
      ) : (
        "Nothing else is waiting for a decision."
      )}
    </div>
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
    <aside
      id="decision"
      aria-label="Decision"
      className="space-y-5 px-4 py-6 sm:px-6 lg:h-full lg:overflow-y-auto"
    >
      <h2 className="sr-only">{pending.length > 0 || needsSettling ? "Your decision" : "Current state"}</h2>
      {request.actions.map((action) => {
        const order = request.orders.find(({ id }) => id === action.orderId);
        const seen = order && seenOrders[order.id];
        const receipt = { action, order, customerName: request.customer.name };
        return (
          // A decided action keeps its receipt and height. Otherwise the next Approve
          // button could slide under a click meant for this one.
          <div key={action.id} role="group" aria-label={actionTitle(action)}>
            <ReceiptSlot />
            {isPending(action) && order && seen ? (
              <DecideAction
                request={request}
                action={action}
                order={order}
                seen={seen}
                sending={sendingCommand(decision)}
                renderReceipt={(headingRef) => <ActionReceipt {...receipt} headingRef={headingRef} />}
                onDecide={decision.mutate}
                onAcknowledge={(checked) => {
                  decision.reset();
                  onAcknowledge(checked);
                }}
              />
            ) : (
              <div role="status" className="space-y-2.5">
                <ActionReceipt {...receipt} />
                <div className={several ? DECIDE_HEIGHT : ""}>
                  <ActionOutcome action={action} viewer={viewer} />
                </div>
              </div>
            )}
          </div>
        );
      })}
      {/* Below every action, because a long note would push the next Approve button down. */}
      {request.actions.map(({ id, reviewNote, ...action }) =>
        reviewNote ? <Note key={id} text={reviewNote} about={several ? `Note on ${actionTitle(action)}` : undefined} /> : null,
      )}
      <DecisionMessage message={messageFor(decision, request, viewer)} />
      <UpdateHistory request={request} viewer={viewer} />
      {needsSettling && <ResolveRequest request={request} decision={decision} />}
      <RequestState request={request} viewer={viewer} />
      {pending.length === 0 && !needsSettling && <NextRequest currentId={request.id} />}
    </aside>
  );
}
