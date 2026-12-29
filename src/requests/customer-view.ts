import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/create-db";
import { actions, agentRuns, supportRequests } from "@/db/schema";
import type { RequestStatus } from "@/domain/request-status";

const MAX_LISTED = 50;

type ActionRow = typeof actions.$inferSelect;

type CustomerOutcome = "DONE" | "WITH_OUR_TEAM" | "DECLINED";

/** A handoff has no result of its own, so its request's status says how it ended. */
const HANDOFF_OUTCOME: Record<RequestStatus, CustomerOutcome> = {
  OPEN: "WITH_OUR_TEAM",
  FOLLOW_UP: "WITH_OUR_TEAM",
  RESOLVED: "DONE",
  CLOSED: "DECLINED",
};

function outcomeOf(action: ActionRow, requestStatus: RequestStatus): CustomerOutcome {
  if (action.type === "HANDOFF") return HANDOFF_OUTCOME[requestStatus];
  if (action.executionStatus === "EXECUTED") return "DONE";
  return action.reviewStatus === "PENDING" ? "WITH_OUR_TEAM" : "DECLINED";
}

/** Never includes risk flags, the agent's explanation or reviewer notes. */
function toCustomerAction(action: ActionRow, requestStatus: RequestStatus) {
  return {
    type: action.type,
    orderId: action.orderId,
    amountPence: action.amountPence,
    outcome: outcomeOf(action, requestStatus),
  };
}

async function readRequests(db: Db, customerId: string, requestId?: string) {
  const requests = await db
    .select()
    .from(supportRequests)
    .where(
      and(
        eq(supportRequests.customerId, customerId),
        requestId === undefined ? undefined : eq(supportRequests.id, requestId),
      ),
    )
    .orderBy(desc(supportRequests.createdAt))
    .limit(MAX_LISTED);
  const ids = requests.map((request) => request.id);
  const [requestActions, runs] = await Promise.all([
    db.select().from(actions).where(inArray(actions.requestId, ids)).orderBy(actions.createdAt),
    db.select().from(agentRuns).where(inArray(agentRuns.requestId, ids)),
  ]);

  return requests.map((request) => {
    const run = runs.find((candidate) => candidate.requestId === request.id);
    return {
      id: request.id,
      message: request.message,
      status: request.status,
      createdAt: request.createdAt,
      isAgentWorking: run?.status === "PROCESSING",
      reply: run?.finalResponse ?? null,
      actions: requestActions
        .filter((action) => action.requestId === request.id)
        .map((action) => toCustomerAction(action, request.status)),
    };
  });
}
export type CustomerRequest = Awaited<ReturnType<typeof readRequests>>[number];

export const listCustomerRequests = (db: Db, customerId: string) => readRequests(db, customerId);

/** Someone else's request looks exactly like a missing one. */
export const findCustomerRequest = async (
  db: Db,
  customerId: string,
  requestId: string,
): Promise<CustomerRequest | undefined> => (await readRequests(db, customerId, requestId))[0];
