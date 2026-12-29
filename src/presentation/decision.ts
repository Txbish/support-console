import type { ReviewCommand, ReviewReply } from "@/client/api";
import type { Detail, DetailAction, DetailOrder } from "@/client/serialized";
import type { ErrorCode } from "@/domain/codes";
import { checkGuardrails } from "@/domain/policy";
import { deriveRequestStatus, type RequestStatus } from "@/domain/request-status";
import { formatDate, formatDateTime, money } from "./format";
import { codeText, ORDER_STATUS } from "./labels";

export const isPending = (action: DetailAction) => action.reviewStatus === "PENDING";

/** Decided or not, these are the actions a reviewer approves or rejects. */
export const isReviewable = (action: DetailAction) => action.reviewStatus !== null;

const isAgentWorking = (request: Detail) => request.run?.status === "PROCESSING";

/** A handoff or follow-up, once no refund or cancellation is left to decide. */
export const canResolve = (request: Detail) =>
  (request.status === "OPEN" || request.status === "FOLLOW_UP") &&
  !isAgentWorking(request) &&
  !request.actions.some(isPending);

/** What stops this from being approved now. The server checks again on approval. */
export function approvalBlocker(action: DetailAction, order: DetailOrder): ErrorCode | null {
  if (action.type === "HANDOFF" || action.amountPence === null) return null;
  return checkGuardrails(order, { type: action.type, amountPence: action.amountPence });
}

/** Mirrors `settleRequest`, so buttons can say what will happen to the request. */
function statusAfter(request: Detail, decided: DetailAction): RequestStatus {
  if (request.status !== "OPEN") return request.status;
  const actions = request.actions.map((action) => (action.id === decided.id ? decided : action));
  return deriveRequestStatus(actions, isAgentWorking(request));
}

const REQUEST_AFTERWARDS: Record<RequestStatus, string> = {
  OPEN: "The request stays open, because something else in it isn't settled.",
  FOLLOW_UP: "The request stays in follow-up.",
  RESOLVED: "The request will be marked resolved.",
  CLOSED: "The request will be closed.",
};

export const approveLabel = (action: DetailAction) =>
  action.type === "CANCELLATION"
    ? `Approve, cancel order and refund ${money(action.amountPence ?? 0)}`
    : `Approve and refund ${money(action.amountPence ?? 0)}`;

export const approveEffect = (request: Detail, action: DetailAction) =>
  REQUEST_AFTERWARDS[
    statusAfter(request, { ...action, reviewStatus: "APPROVED", executionStatus: "EXECUTED" })
  ];

export interface RejectOption {
  outcome: "CLOSE" | "FOLLOW_UP";
  label: string;
}

const REJECT_LABELS: Record<Exclude<RequestStatus, "OPEN">, string> = {
  FOLLOW_UP: "Reject, request stays in follow-up",
  RESOLVED: "Reject and mark resolved",
  CLOSED: "Reject and close request",
};

/** Follow-up is only a choice while the request is open. After that it can't change here. */
export function rejectOptions(request: Detail, action: DetailAction): RejectOption[] {
  const after = statusAfter(request, { ...action, reviewStatus: "REJECTED" });
  const onlyThis = `Reject this ${action.type === "CANCELLATION" ? "cancellation" : "refund"} only`;
  const close: RejectOption = { outcome: "CLOSE", label: after === "OPEN" ? onlyThis : REJECT_LABELS[after] };
  return request.status === "OPEN"
    ? [close, { outcome: "FOLLOW_UP", label: "Reject and move to Follow-ups" }]
    : [close];
}

export interface OrderChange {
  label: string;
  before: string;
  after: string;
}

const dateOrNone = (iso: string | null) => (iso ? formatDate(iso) : "None");

/** What changed since the reviewer read the order. */
export function orderChanges(before: DetailOrder, after: DetailOrder): OrderChange[] {
  const rows: OrderChange[] = [
    { label: "Status", before: ORDER_STATUS[before.status], after: ORDER_STATUS[after.status] },
    { label: "Refunded", before: money(before.refundedPence), after: money(after.refundedPence) },
    { label: "Paid", before: money(before.paidPence), after: money(after.paidPence) },
    { label: "Shipped", before: dateOrNone(before.shippedAt), after: dateOrNone(after.shippedAt) },
    { label: "Delivered", before: dateOrNone(before.deliveredAt), after: dateOrNone(after.deliveredAt) },
    { label: "Cancelled", before: dateOrNone(before.cancelledAt), after: dateOrNone(after.cancelledAt) },
  ];
  return rows.filter((row) => row.before !== row.after);
}

/** Who decided an action, and when. Null while nobody has. */
export function reviewedLine(action: DetailAction, viewer: string): string | null {
  if (!action.reviewedBy || !action.reviewedAt) return null;
  const verb = action.reviewStatus === "REJECTED" ? "Rejected" : "Approved";
  const by = action.reviewedBy === viewer ? "you" : action.reviewedBy;
  return `${verb} by ${by} on ${formatDateTime(action.reviewedAt)}`;
}

const UPDATE_TEXT: Record<RequestStatus, string> = {
  OPEN: "Reopened",
  FOLLOW_UP: "Kept open for follow-up",
  RESOLVED: "Marked resolved",
  CLOSED: "Closed",
};
export const updateText = (status: RequestStatus) => UPDATE_TEXT[status];

const normalise = (message: string) => message.trim().replace(/\s+/g, " ").toLowerCase();

/** The customer sent the same text again. */
export const isRepeat = (a: { message: string }, b: { message: string }) =>
  normalise(a.message) === normalise(b.message);

export interface Notice {
  tone: "good" | "info";
  title: string;
  body: string;
}

/**
 * Explains the answer to a decision. A conflict isn't an error: the store is
 * safe, and the reviewer needs to know what is true now.
 */
export function describeReply(
  command: ReviewCommand,
  reply: ReviewReply,
  viewer: string,
): Notice {
  const request = reply.request ?? null;
  const action =
    command.kind === "resolve" ? undefined : request?.actions.find(({ id }) => id === command.actionId);
  return reply.ok
    ? { tone: "good", ...describeSuccess(command, action) }
    : { tone: "info", ...describeConflict(reply.code, request, action, viewer) };
}

type NoticeText = Omit<Notice, "tone">;

function describeSuccess(command: ReviewCommand, action: DetailAction | undefined): NoticeText {
  if (command.kind === "resolve") return { title: "Request updated", body: "Your note was saved with it." };
  if (command.kind === "reject") return { title: "Rejected", body: "No money moved." };
  const amount = action?.amountPence ? money(action.amountPence) : "The payment";
  return action?.type === "CANCELLATION"
    ? { title: "Order cancelled", body: `${amount} was refunded.` }
    : { title: "Refund made", body: `${amount} was refunded.` };
}

function alreadyHandledText(action: DetailAction | undefined, viewer: string): string {
  // The server couldn't read the state back, so don't guess what happened.
  if (!action) return "Your click changed nothing. This page will show what was decided.";
  // Usually a retry after a lost reply.
  if (action.reviewedBy === viewer) return "Your earlier click was saved. This one changed nothing.";
  return action.executionStatus === "EXECUTED"
    ? "It ran once, before your click. Your click changed nothing."
    : "Your click changed nothing, and no money moved.";
}

function describeConflict(
  code: ErrorCode,
  request: Detail | null,
  action: DetailAction | undefined,
  viewer: string,
): NoticeText {
  switch (code) {
    case "ESCALATION_ALREADY_HANDLED":
      return {
        title: (action && reviewedLine(action, viewer)) ?? "Someone already decided this",
        body: alreadyHandledText(action, viewer),
      };
    case "STALE_ORDER_VERSION":
      return { title: "The order changed, so nothing ran", body: "Check the new details, then decide again." };
    case "REQUEST_ALREADY_HANDLED":
      return {
        title: request?.handledBy
          ? `Already updated by ${request.handledBy === viewer ? "you" : request.handledBy}`
          : "Already updated by someone else",
        body: "Your change wasn't saved. The latest state is shown here.",
      };
    case "REQUEST_AWAITING_DECISION":
      return { title: "Not ready to settle", body: "Something in this request still needs a decision first." };
    case "ESCALATION_NOT_FOUND":
    case "REQUEST_NOT_FOUND":
      return { title: "This no longer exists", body: "The demo data may have been reset. Nothing was changed." };
    case "VALIDATION_FAILED":
      return { title: "Not saved", body: "The server didn't accept the note. Nothing was changed." };
    default:
      return {
        title: "Blocked, so nothing ran",
        body: `${codeText(code)}. No money moved${request?.status === "FOLLOW_UP" ? ", and the request now needs follow-up" : ""}.`,
      };
  }
}
