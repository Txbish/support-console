"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import type { QueueRow } from "@/client/serialized";
import { elapsed, formatDateTime, money } from "@/presentation/format";
import { actionName, actionTitle, ANSWERED, isAnswered, queueReasons, queueStatus, REQUEST_STATUS, type Label } from "@/presentation/labels";
import { isWaitingTab } from "@/presentation/queue-tabs";
import type { QueueTab } from "@/requests/queue";
import { Avatar, Badge } from "../ui";

type Action = QueueRow["actions"][number];

const MAX_REASONS = 2;
const AGENT_WORKING: Label = { text: "Agent working", tone: "info" };

/**
 * Below the `@6xl` container width there's no room for seven columns, so each
 * request becomes a small grid. The roles keep it a table for screen readers.
 */
const CELL = "min-w-0 align-top @6xl:table-cell @6xl:px-3 @6xl:py-4";

function Cell({ className = "", rowSpan, children }: { className?: string; rowSpan?: number; children?: ReactNode }) {
  return (
    <td role="cell" rowSpan={rowSpan} className={`${CELL} ${className}`}>
      {children}
    </td>
  );
}

const Reasons = ({ action }: { action: Action }) => {
  const reasons = queueReasons(action);
  const hidden = reasons.length - MAX_REASONS;
  if (reasons.length === 0) return <span className="text-muted @max-6xl:hidden">None</span>;
  return (
    <ul>
      {reasons.slice(0, MAX_REASONS).map((reason) => (
        <li key={reason} className="line-clamp-3">
          {reason}
        </li>
      ))}
      {hidden > 0 && <li className="text-muted">+{hidden} more</li>}
    </ul>
  );
};

/** One action's columns. A request with several actions has a row for each. */
function ActionCells({ request, action, tab }: { request: QueueRow; action: Action | undefined; tab: QueueTab }) {
  if (!action) {
    const answered = isAnswered(request);
    const status = answered ? ANSWERED : REQUEST_STATUS[request.status];
    return (
      <>
        <Cell className="text-muted @max-6xl:order-4">{answered ? "None needed" : "None yet"}</Cell>
        <Cell className="@max-6xl:hidden" />
        <Cell className="@max-6xl:order-6 @max-6xl:col-span-2">
          <Badge label={request.runStatus === "PROCESSING" ? AGENT_WORKING : status} />
        </Cell>
        <Cell className="@max-6xl:hidden" />
      </>
    );
  }
  // Said here because the action's own badge can't show it.
  const isFollowedUp = request.status === "FOLLOW_UP" && tab !== "FOLLOW_UP" && action.type !== "HANDOFF";
  return (
    <>
      <Cell className="font-bold @max-6xl:order-4">{actionName(action)}</Cell>
      <Cell className="text-right text-lg leading-[1.4rem] font-bold tabular-nums @max-6xl:order-5">
        {action.amountPence !== null && money(action.amountPence)}
      </Cell>
      <Cell className="@max-6xl:order-7 @max-6xl:col-span-2">
        <span className="flex flex-wrap gap-1">
          <Badge label={queueStatus(action, request.status)} />
          {isFollowedUp && <Badge label={REQUEST_STATUS.FOLLOW_UP} />}
        </span>
      </Cell>
      <Cell className="@max-6xl:order-6 @max-6xl:col-span-2">
        <Reasons action={action} />
      </Cell>
    </>
  );
}

const ROW = "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-4 sm:px-6 @6xl:table-row";

function RequestRows({ request, tab, now }: { request: QueueRow; tab: QueueTab; now: number }) {
  const router = useRouter();
  const [first, ...rest] = request.actions;
  const href = `/review/${request.id}?tab=${tab}`;
  const rowSpan = Math.max(1, request.actions.length);

  /** A shortcut for the mouse. The link in the first cell is the real control. */
  function openRow(event: MouseEvent<HTMLElement>) {
    const isLink = event.target instanceof Element && event.target.closest("a");
    if (isLink || window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) window.open(href, "_blank", "noopener");
    else router.push(href);
  }

  return (
    <motion.tbody
      // Slides to its new place when the queue changes, so nobody loses the row they were on.
      layout="position"
      exit={{ opacity: 0 }}
      role="rowgroup"
      onClick={openRow}
      className="block cursor-pointer border-t-2 border-line py-4 transition-colors first-of-type:border-t-0 last:rounded-b-[1.75rem] hover:bg-blush has-[a:focus-visible]:bg-blush @6xl:table-row-group"
    >
      <tr role="row" className={ROW}>
        <Cell rowSpan={rowSpan} className="@max-6xl:order-1 @6xl:pl-6">
          <Link
            href={href}
            aria-label={[request.customerName, ...request.actions.map(actionTitle)].join(": ")}
            className="flex items-center gap-3 rounded-lg text-lg leading-6 font-bold underline-offset-4 hover:underline"
          >
            <Avatar name={request.customerName} />
            <span className="min-w-0 break-words">{request.customerName}</span>
          </Link>
        </Cell>
        <Cell rowSpan={rowSpan} className="@max-6xl:order-3 @max-6xl:col-span-2">
          <p className="line-clamp-2 break-words text-muted">{request.message}</p>
        </Cell>
        <ActionCells request={request} action={first} tab={tab} />
        <Cell rowSpan={rowSpan} className="self-center text-right whitespace-nowrap text-muted tabular-nums @max-6xl:order-2 @6xl:pr-6">
          <time dateTime={request.createdAt} title={formatDateTime(request.createdAt)}>
            {elapsed(request.createdAt, now)}
          </time>
        </Cell>
      </tr>
      {rest.map((action) => (
        <tr key={action.id} role="row" className={`${ROW} @max-6xl:mt-3`}>
          <ActionCells request={request} action={action} tab={tab} />
        </tr>
      ))}
    </motion.tbody>
  );
}

export function QueueTable({ tab, requests, now }: { tab: QueueTab; requests: QueueRow[]; now: number }) {
  const heading = "border-b-2 border-line px-3 py-3.5 font-medium first:pl-6 last:pr-6";
  return (
    <table role="table" aria-label="Requests" className="block w-full text-base @6xl:table @6xl:table-fixed">
      <colgroup className="hidden @6xl:table-column-group">
        <col className="w-[12.5rem]" />
        <col />
        <col className="w-[9.5rem]" />
        <col className="w-[7rem]" />
        <col className="w-[13.5rem]" />
        <col className="w-[13rem]" />
        <col className="w-[5.5rem]" />
      </colgroup>
      <thead role="rowgroup" className="hidden text-left text-sm text-muted @6xl:table-header-group">
        <tr role="row">
          <th scope="col" role="columnheader" className={heading}>Customer</th>
          <th scope="col" role="columnheader" className={heading}>Request</th>
          <th scope="col" role="columnheader" className={heading}>Proposed action</th>
          <th scope="col" role="columnheader" className={`${heading} text-right`}>Amount</th>
          <th scope="col" role="columnheader" className={heading}>Status</th>
          <th scope="col" role="columnheader" className={heading}>Reason</th>
          <th scope="col" role="columnheader" className={`${heading} text-right`}>{isWaitingTab(tab) ? "Waiting" : "Age"}</th>
        </tr>
      </thead>
      <AnimatePresence initial={false}>
        {requests.map((request) => (
          <RequestRows key={request.id} request={request} tab={tab} now={now} />
        ))}
      </AnimatePresence>
    </table>
  );
}
