"use client";

import { useRef, useState } from "react";
import type { ReviewCommand } from "@/client/api";
import type { Detail, DetailAction, DetailOrder } from "@/client/serialized";
import {
  approvalBlocker,
  approveEffect,
  approveLabel,
  orderChanges,
  rejectOptions,
} from "@/presentation/decision";
import { actionTitle, codeText } from "@/presentation/labels";
import { Button, Notice } from "../ui";
import { NoteForm } from "./note-form";

function OrderChanged({
  seen,
  order,
  onAcknowledge,
}: {
  seen: DetailOrder;
  order: DetailOrder;
  onAcknowledge: () => void;
}) {
  return (
    <Notice tone="waiting" title={`Order ${order.id} changed while you were here`}>
      <ul>
        {orderChanges(seen, order).map((change) => (
          <li key={change.label}>
            {change.label}: {change.before} → <strong>{change.after}</strong>
          </li>
        ))}
      </ul>
      <Button className="mt-3" onClick={onAcknowledge}>
        I&apos;ve checked the new details
      </Button>
    </Notice>
  );
}

/** `seen` is the order as the reviewer last read it, which may be older than `order`. */
export function DecideAction({
  request,
  action,
  order,
  seen,
  isBusy,
  onDecide,
  onAcknowledge,
}: {
  request: Detail;
  action: DetailAction;
  order: DetailOrder;
  seen: DetailOrder;
  isBusy: boolean;
  onDecide: (command: ReviewCommand) => void;
  onAcknowledge: (order: DetailOrder) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isRejecting, setIsRejecting] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);
  const blocker = approvalBlocker(action, order);
  const hasChanged = seen.version !== order.version;

  return (
    <div className="space-y-3">
      <h3 ref={heading} tabIndex={-1} className="font-semibold">
        {actionTitle(action)}
      </h3>
      {!blocker && (
        <div>
          <Button
            variant="primary"
            className="w-full"
            disabled={isBusy || hasChanged}
            onClick={() =>
              onDecide({ kind: "approve", actionId: action.id, expectedOrderVersion: seen.version })
            }
          >
            {approveLabel(action)}
          </Button>
          <p className="mt-1.5 text-sm text-muted">{approveEffect(request, action)}</p>
        </div>
      )}
      {/* Below the button on purpose: above it, the "checked" button could slide under a click meant for Approve. */}
      <div role="status" className="empty:hidden">
        {blocker && (
          <Notice tone="bad" title="This can no longer be approved">
            {codeText(blocker)}. Reject it to clear it from the queue.
          </Notice>
        )}
        {hasChanged && !blocker && (
          <OrderChanged
            seen={seen}
            order={order}
            onAcknowledge={() => {
              heading.current?.focus();
              onAcknowledge(order);
            }}
          />
        )}
      </div>
      {isRejecting ? (
        <NoteForm
          label="Why are you rejecting this?"
          choices={rejectOptions(request, action)}
          isBusy={isBusy}
          onSubmit={(outcome, note) => onDecide({ kind: "reject", actionId: action.id, outcome, note })}
          onCancel={() => {
            setIsRejecting(false);
            setWasCancelled(true);
          }}
        />
      ) : (
        <Button
          className="w-full"
          autoFocus={wasCancelled}
          disabled={isBusy}
          onClick={() => setIsRejecting(true)}
        >
          Reject, with a note
        </Button>
      )}
    </div>
  );
}
