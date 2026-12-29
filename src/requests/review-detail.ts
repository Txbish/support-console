import { asc, eq, inArray } from "drizzle-orm";
import { countRecentRefunds } from "@/actions/history";
import type { Db } from "@/db/create-db";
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
async function readOrders(db: Db, orderIds: number[]) {
  const [rows, items] = await Promise.all([
    db.select().from(orders).where(inArray(orders.id, orderIds)).orderBy(asc(orders.id)),
    db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
  ]);
  return rows.map((order) => ({
    ...order,
    items: items
      .filter((item) => item.orderId === order.id)
      .map(({ name, quantity, unitPricePence }) => ({ name, quantity, unitPricePence })),
  }));
}

/** Everything a reviewer needs to decide, and the full trace behind it. */
export async function readReviewDetail(db: Db, requestId: string, now = new Date()) {
  const [found] = await db
    .select({ request: supportRequests, customer: customers })
    .from(supportRequests)
    .innerJoin(customers, eq(customers.id, supportRequests.customerId))
    .where(eq(supportRequests.id, requestId));
  if (!found) return undefined;
  const { request, customer } = found;

  const [requestActions, runs, trace, reviewerRows, recentRefunds] = await Promise.all([
    db.select().from(actions).where(eq(actions.requestId, requestId)).orderBy(asc(actions.createdAt)),
    db.select().from(agentRuns).where(eq(agentRuns.requestId, requestId)),
    db
      .select({ call: toolCalls })
      .from(toolCalls)
      .innerJoin(agentRuns, eq(agentRuns.id, toolCalls.runId))
      .where(eq(agentRuns.requestId, requestId))
      .orderBy(asc(toolCalls.sequence)),
    db.select({ id: reviewers.id, name: reviewers.name }).from(reviewers),
    countRecentRefunds(db, customer.id, now),
  ]);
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
