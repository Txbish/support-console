"use client";

import { useRef, useState, type ReactNode, type Ref } from "react";
import type { ReviewCommand } from "@/client/api";
import type { Detail, DetailAction, DetailOrder } from "@/client/serialized";
import {
  approvalBlocker,
  approveEffect,
  approveLabel,
  orderChanges,
  rejectOptions,
} from "@/presentation/decision";
import { codeText } from "@/presentation/labels";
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
      <Button variant="danger" className="mt-3 w-full" onClick={onAcknowledge}>
        I&apos;ve checked the new details
      </Button>
    </Notice>
  );
}

/** Room for both buttons, kept after a decision so that nothing below moves. */
export const DECIDE_HEIGHT = "min-h-46";

/** `seen` is the order as the reviewer last read it, which may be older than `order`. */
export function DecideAction({
  request,
  action,
  order,
  seen,
  sending,
  renderReceipt,
  onDecide,
  onAcknowledge,
}: {
  request: Detail;
  action: DetailAction;
  order: DetailOrder;
  seen: DetailOrder;
  /** The decision now waiting for the server, on this action or another. */
  sending: ReviewCommand | null;
  /** The receipt holds the heading, which takes focus after a check. */
  renderReceipt: (headingRef: Ref<HTMLHeadingElement>) => ReactNode;
  onDecide: (command: ReviewCommand) => void;
  onAcknowledge: (order: DetailOrder) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isRejecting, setIsRejecting] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);
  const blocker = approvalBlocker(action, order);
  const isBusy = sending !== null;
  const isApproving = sending?.kind === "approve" && sending.actionId === action.id;
  const rejecting = sending?.kind === "reject" && sending.actionId === action.id ? sending.outcome : null;
  const hasChanged = seen.version !== order.version;

  return (
    <div className="space-y-2.5">
      {renderReceipt(heading)}
      <div className={`space-y-2.5 ${DECIDE_HEIGHT}`}>
      {!blocker && (
        <div className="pt-1.5">
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={isApproving}
            disabled={isBusy || hasChanged}
            onClick={() =>
              onDecide({ kind: "approve", actionId: action.id, expectedOrderVersion: seen.version })
            }
          >
            {approveLabel(action)}
          </Button>
          <p className="mt-2 text-center text-sm text-muted">
            {isApproving ? "Waiting for the server to confirm." : approveEffect(request, action)}
          </p>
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
          choices={rejectOptions(request, action).map((option, index) => ({ ...option, variant: index === 0 ? "danger" : "secondary" }))}
          isBusy={isBusy}
          submitting={rejecting}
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
          Reject
        </Button>
      )}
      </div>
    </div>
  );
}
