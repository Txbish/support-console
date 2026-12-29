import { and, asc, desc, eq, gte, inArray, isNotNull, ne, notInArray, or } from "drizzle-orm";
import { countRecentRefunds } from "@/actions/history";
import type { Db, Tx } from "@/db/create-db";
import {
  actions,
  agentRuns,
  customers,
  orderItems,
  orders,
  requestUpdates,
  reviewers,
  supportRequests,
  toolCalls,
} from "@/db/schema";
import { POLICY } from "@/domain/policy";

const isPresent = <T>(value: T | null): value is T => value !== null;

/** The agent may have linked no order, or the wrong one, so show what else it could be. */
async function readOtherOrders(db: Tx, customerId: string, linkedIds: number[]) {
  const rows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.customerId, customerId), notInArray(orders.id, linkedIds)))
    .orderBy(desc(orders.placedAt), desc(orders.id))
    .limit(MAX_OTHER_ORDERS);
  const ids = rows.map(({ id }) => id);
  const found = await readOrders(db, ids);
  return found.toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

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

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RELATED = 5;
const MAX_OTHER_ORDERS = 10;

/**
 * This customer's other requests that a person is dealing with, or recently did.
 * Nothing in code stops two reviewers from each sending a replacement.
 */
function readRelated(db: Tx, request: typeof supportRequests.$inferSelect, now: Date) {
  const since = new Date(now.getTime() - POLICY.returnWindowDays * DAY_MS);
  return db
    .select({
      id: supportRequests.id,
      message: supportRequests.message,
      status: supportRequests.status,
      createdAt: supportRequests.createdAt,
    })
    .from(supportRequests)
    .where(
      and(
        eq(supportRequests.customerId, request.customerId),
        ne(supportRequests.id, request.id),
        or(
          inArray(supportRequests.status, ["OPEN", "FOLLOW_UP"]),
          and(
            isNotNull(supportRequests.handledBy),
            gte(supportRequests.finishedAt, since),
          ),
        ),
      ),
    )
    .orderBy(desc(supportRequests.createdAt))
    .limit(MAX_RELATED);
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
  const updates = await db
    .select()
    .from(requestUpdates)
    .where(eq(requestUpdates.requestId, requestId))
    .orderBy(asc(requestUpdates.createdAt));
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
    updates: updates.map(({ id, reviewerId, status, note, createdAt }) => ({
      id,
      reviewer: reviewerName(reviewerId),
      status,
      note,
      createdAt,
    })),
    related: await readRelated(db, request, now),
    customer: { name: customer.name, email: customer.email, recentRefunds },
    orders: await readOrders(db, orderIds),
    otherOrders: await readOtherOrders(db, customer.id, orderIds),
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
