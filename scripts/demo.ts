import { createAgentTools } from "@/agent/tools";
import { createRun, finishRun } from "@/agent/run-lifecycle";
import { createTrace } from "@/agent/trace";
import { approveEscalation, rejectEscalation, resolveRequest, type ReviewResult } from "@/actions/review";
import { createDb, type Db } from "@/db/create-db";
import { readDatabaseUrl } from "@/db/env";
import { actions, agentRuns, customers, orderItems, orders, supportRequests } from "@/db/schema";
import { resetDemoData } from "@/db/seed";
import { REVIEWERS } from "@/db/seed-data";
import { eq } from "drizzle-orm";
import { DEMO_SCENARIOS, type DemoReview, type DemoScenario } from "./demo-scenarios";
import { loadLocalEnv } from "./load-env";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const DEMO_MODEL = "sample-data";

async function insertCustomer(db: Db, { customer, orders: list }: DemoScenario, now: Date): Promise<string> {
  const daysAgo = (days?: number) => (days === undefined ? null : new Date(now.getTime() - days * DAY_MS));
  const [{ id }] = await db.insert(customers).values(customer).returning({ id: customers.id });
  await db.insert(orders).values(
    list.map((order) => ({
      id: order.id,
      customerId: id,
      status: order.deliveredDaysAgo ? ("DELIVERED" as const) : order.shippedDaysAgo ? ("SHIPPED" as const) : ("PLACED" as const),
      paidPence: order.unitPricePence * (order.quantity ?? 1),
      placedAt: new Date(now.getTime() - order.placedDaysAgo * DAY_MS),
      shippedAt: daysAgo(order.shippedDaysAgo),
      deliveredAt: daysAgo(order.deliveredDaysAgo),
    })),
  );
  await db.insert(orderItems).values(
    list.map((order) => ({ orderId: order.id, name: order.item, quantity: order.quantity ?? 1, unitPricePence: order.unitPricePence })),
  );
  return id;
}

/** Calls the agent's own tools, so policy decides each outcome and the trace is real. */
async function runAgent(db: Db, customerId: string, scenario: DemoScenario): Promise<string> {
  const context = await createRun(db, { customerId, message: scenario.message, model: DEMO_MODEL });
  const stopRun = (code: string, cause?: unknown) => {
    throw new Error(`Demo agent stopped: ${code}`, { cause });
  };
  const tools = createAgentTools({ db, context, trace: createTrace(db, context.runId), stopRun });
  for (const [index, call] of scenario.calls.entries()) {
    const execute = tools[call.tool].execute as (input: unknown, options: object) => Promise<unknown>;
    await execute(call.input, { toolCallId: `demo-${index}`, messages: [] });
  }
  await finishRun(
    db,
    context,
    scenario.reply === null ? { ok: false, code: "PROVIDER_TIMEOUT" } : { ok: true, response: scenario.reply },
  );
  return context.requestId;
}

async function review(db: Db, requestId: string, decision: DemoReview, at: Date): Promise<ReviewResult> {
  const reviewerId = REVIEWERS[decision.by].id;
  if (decision.kind === "resolve") {
    const { note, outcome } = decision;
    return resolveRequest(db, { requestId, reviewerId, note, outcome, expectedStatus: "OPEN" }, at);
  }
  const [action] = await db.select().from(actions).where(eq(actions.requestId, requestId));
  if (decision.kind === "reject") {
    const { note, outcome } = decision;
    return rejectEscalation(db, { actionId: action.id, reviewerId, note, outcome }, at);
  }
  const [order] = await db.select().from(orders).where(eq(orders.id, action.orderId ?? 0));
  return approveEscalation(db, { actionId: action.id, reviewerId, expectedOrderVersion: order.version, note: decision.note }, at);
}

/** Everything above ran just now. Moves it back to when it is meant to have happened. */
async function backdate(db: Db, requestId: string, at: Date) {
  const [request] = await db.select().from(supportRequests).where(eq(supportRequests.id, requestId));
  await db
    .update(supportRequests)
    .set({ createdAt: at, finishedAt: request.finishedAt && at })
    .where(eq(supportRequests.id, requestId));
  await db.update(agentRuns).set({ startedAt: at, finishedAt: at }).where(eq(agentRuns.requestId, requestId));
  await db.update(actions).set({ createdAt: at }).where(eq(actions.requestId, requestId));
}

async function addScenario(db: Db, scenario: DemoScenario, now: Date) {
  const at = new Date(now.getTime() - scenario.minutesAgo * MINUTE_MS);
  const requestId = await runAgent(db, await insertCustomer(db, scenario, now), scenario);
  await backdate(db, requestId, at);
  if (!scenario.review) return;
  const result = await review(db, requestId, scenario.review, new Date(at.getTime() + scenario.review.minutesLater * MINUTE_MS));
  if (!result.ok) throw new Error(`Couldn't review ${scenario.customer.name}'s request: ${result.code}`);
}

async function main() {
  loadLocalEnv();
  const { db, pool } = createDb(readDatabaseUrl("DATABASE_URL_DIRECT"), 1);
  try {
    const now = new Date();
    await resetDemoData(db, now);
    for (const scenario of DEMO_SCENARIOS) await addScenario(db, scenario, now);
    console.info(`Demo data reset, with ${DEMO_SCENARIOS.length} sample requests.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Adding the sample requests failed:", error);
  process.exitCode = 1;
});
