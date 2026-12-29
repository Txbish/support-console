import type { actions, supportRequests } from "@/db/schema";

type Action = Pick<
  typeof actions.$inferSelect,
  "type" | "reviewStatus" | "executionStatus"
>;
export type RequestStatus = (typeof supportRequests.$inferSelect)["status"];

/** What a request's status should be once its actions have settled. */
export function deriveRequestStatus(
  requestActions: readonly Action[],
  isRunActive: boolean,
  /** The agent answered the customer and says nothing needed doing. */
  isAnswered = false,
): RequestStatus {
  const has = (test: (action: Action) => boolean) => requestActions.some(test);

  if (isRunActive) return "OPEN";
  // Without an answer, no actions at all means nobody has dealt with it yet.
  if (requestActions.length === 0) return isAnswered ? "RESOLVED" : "OPEN";
  if (has((a) => a.reviewStatus === "PENDING" || a.type === "HANDOFF")) return "OPEN";
  if (has((a) => a.executionStatus === "BLOCKED")) return "FOLLOW_UP";
  if (has((a) => a.executionStatus === "EXECUTED")) return "RESOLVED";
  return "CLOSED";
}
