import { asc, eq, inArray } from "drizzle-orm";
import { countRecentRefunds } from "@/actions/history";
import type { Db, Tx } from "@/db/create-db";
import {
  actions,
  agentRuns,
  customers,
  orderItems,
  orders,
  reviewers,
  supportRequests,
  toolCalls,
} from "@/db/schema";

const isPresent = <T>(value: T | null): value is T => value !== null;

/** Each order's facts and `version` come from one row, so they always match. */
async function readOrders(db: Tx, orderIds: number[]) {
  const rows = await db.select().from(orders).where(inArray(orders.id, orderIds)).orderBy(asc(orders.id));
  const items = await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds));
  return rows.map((order) => ({
    ...order,
    items: items
      .filter((item) => item.orderId === order.id)
      .map(({ name, quantity, unitPricePence }) => ({ name, quantity, unitPricePence })),
  }));
}

/**
 * Everything a reviewer needs to decide, and the full trace behind it.
 *
 * Read from one snapshot. Otherwise a read that overlaps an approval could show
 * an action as pending beside an order that is already refunded.
 */
export const readReviewDetail = (db: Db, requestId: string, now = new Date()) =>
  db.transaction((tx) => readSnapshot(tx, requestId, now), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });

async function readSnapshot(db: Tx, requestId: string, now: Date) {
  const [found] = await db
    .select({ request: supportRequests, customer: customers })
    .from(supportRequests)
    .innerJoin(customers, eq(customers.id, supportRequests.customerId))
    .where(eq(supportRequests.id, requestId));
  if (!found) return undefined;
  const { request, customer } = found;

  const requestActions = await db
    .select()
    .from(actions)
    .where(eq(actions.requestId, requestId))
    .orderBy(asc(actions.createdAt));
  const runs = await db.select().from(agentRuns).where(eq(agentRuns.requestId, requestId));
  const trace = await db
    .select({ call: toolCalls })
    .from(toolCalls)
    .innerJoin(agentRuns, eq(agentRuns.id, toolCalls.runId))
    .where(eq(agentRuns.requestId, requestId))
    .orderBy(asc(toolCalls.sequence));
  const reviewerRows = await db.select({ id: reviewers.id, name: reviewers.name }).from(reviewers);
  const recentRefunds = await countRecentRefunds(db, customer.id, now);
  const reviewerName = (id: string | null) =>
    reviewerRows.find((reviewer) => reviewer.id === id)?.name ?? null;
  const orderIds = [...new Set(requestActions.map((action) => action.orderId).filter(isPresent))];
  const run = runs.at(0);

  return {
    id: request.id,
    message: request.message,
    status: request.status,
    createdAt: request.createdAt,
    finishedAt: request.finishedAt,
    outcomeNote: request.outcomeNote,
    handledBy: reviewerName(request.handledBy),
    customer: { name: customer.name, email: customer.email, recentRefunds },
    orders: await readOrders(db, orderIds),
    actions: requestActions.map((action) => ({
      id: action.id,
      type: action.type,
      category: action.category,
      orderId: action.orderId,
      amountPence: action.amountPence,
      explanation: action.explanation,
      decision: action.decision,
      riskFlags: action.riskFlags,
      errorCode: action.errorCode,
      reviewStatus: action.reviewStatus,
      executionStatus: action.executionStatus,
      reviewedBy: reviewerName(action.reviewedBy),
      reviewedAt: action.reviewedAt,
      reviewNote: action.reviewNote,
      executedAt: action.executedAt,
      createdAt: action.createdAt,
    })),
    run: run
      ? {
          status: run.status,
          model: run.model,
          reply: run.finalResponse,
          errorCode: run.errorCode,
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
          toolCalls: trace.map(({ call }) => ({
            sequence: call.sequence,
            toolName: call.toolName,
            input: call.input,
            output: call.output,
            errorCode: call.errorCode,
            durationMs: call.durationMs,
          })),
        }
      : null,
  };
}
export type ReviewDetail = NonNullable<Awaited<ReturnType<typeof readReviewDetail>>>;
