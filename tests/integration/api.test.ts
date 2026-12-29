import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proposeAction, recordHandoff } from "@/actions/propose";
import { REQUEST_LIMITS } from "@/agent/rate-limit";
import * as customerRequests from "@/app/api/requests/route";
import * as customerRequest from "@/app/api/requests/[id]/route";
import * as helpRoute from "@/app/api/requests/[id]/help/route";
import * as approveRoute from "@/app/api/review/actions/[id]/approve/route";
import * as rejectRoute from "@/app/api/review/actions/[id]/reject/route";
import * as queueRoute from "@/app/api/review/requests/route";
import * as detailRoute from "@/app/api/review/requests/[id]/route";
import * as resolveRoute from "@/app/api/review/requests/[id]/resolve/route";
import * as resetRoute from "@/app/api/review/reset/route";
import * as session from "@/app/api/session/route";
import { resetDemoData } from "@/db/seed";
import { browser, CookieJar, customer, post, reviewer, signInAs, withId } from "../helpers/api";
import { readOutcome } from "../helpers/agent";
import { completeRun, countRefunds, escalate, refund, startRun, times, waitForBlocked } from "../helpers/fixtures";
import { calls, says, scriptedModel } from "../helpers/scripted-model";
import { createTestDb } from "../helpers/test-db";

const deferred = vi.hoisted(() => [] as (() => Promise<void>)[]);
const llm = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => deferred.push(work) }));
vi.mock("next/headers", async () => {
  const { browser } = await import("../helpers/api");
  return { cookies: async () => browser.current };
});
vi.mock("@/agent/model", () => ({ getAgentModel: () => llm.current }));
const { db, pool } = createTestDb();
vi.mock("@/db", () => ({ getDb: () => db }));

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "s".repeat(32));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  deferred.length = 0;
  llm.current = scriptedModel(says("Hello"));
  browser.current = new CookieJar();
  await resetDemoData(db);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => pool.end());

const read = async (response: Response) => ({ status: response.status, body: await response.json() });
const queue = (tab?: string) =>
  queueRoute.GET(new Request(`http://test/${tab ? `?tab=${tab}` : ""}`)).then(read);
const approve = (id: string, expectedOrderVersion = 1) =>
  approveRoute.POST(post({ expectedOrderVersion }), withId(id)).then(read);
const reject = (id: string, body: object) => rejectRoute.POST(post(body), withId(id)).then(read);
const resolve = (id: string, body: object) => resolveRoute.POST(post(body), withId(id)).then(read);
const UNKNOWN_ID = "c0000000-0000-4000-8000-000000000001";

describe("access", () => {
  const reviewerRoutes: [string, () => Promise<Response>][] = [
    ["queue", () => queueRoute.GET(new Request("http://test"))],
    ["detail", () => detailRoute.GET(new Request("http://test"), withId(UNKNOWN_ID))],
    ["approve", () => approveRoute.POST(post({ expectedOrderVersion: 1 }), withId(UNKNOWN_ID))],
    ["reject", () => rejectRoute.POST(post({ note: "n", outcome: "CLOSE" }), withId(UNKNOWN_ID))],
    ["resolve", () => resolveRoute.POST(post({}), withId(UNKNOWN_ID))],
    ["reset", () => resetRoute.POST()],
  ];
  const customerRoutes: [string, () => Promise<Response>][] = [
    ["list", () => customerRequests.GET()],
    ["submit", () => customerRequests.POST(post({ message: "Hi" }))],
    ["read", () => customerRequest.GET(new Request("http://test"), withId(UNKNOWN_ID))],
    ["help", () => helpRoute.POST(post({}), withId(UNKNOWN_ID))],
  ];

  it.each([...reviewerRoutes, ...customerRoutes])("needs a sign-in: %s", async (_name, call) => {
    expect(await read(await call())).toEqual({ status: 401, body: { ok: false, code: "UNAUTHORIZED" } });
  });

  it.each(reviewerRoutes)("keeps customers out of reviewer routes: %s", async (_name, call) => {
    await signInAs(customer("maria"));
    expect((await call()).status).toBe(403);
  });

  it.each(customerRoutes)("keeps reviewers out of customer routes: %s", async (_name, call) => {
    await signInAs(reviewer("sam"));
    expect((await call()).status).toBe(403);
  });

  it("ignores a forged cookie", async () => {
    browser.current.set("support_session", JSON.stringify({ account: reviewer("sam") }));
    expect((await queue()).status).toBe(401);
  });

  it("signs in, reports the account and signs out", async () => {
    await signInAs(customer("maria"));
    expect((await read(await session.GET())).body.account).toMatchObject({ role: "customer", name: "Maria Lopez" });
    await session.DELETE();
    expect((await read(await session.GET())).body.account).toBeNull();
  });

  it("won't sign a customer in as a reviewer", async () => {
    const response = await session.POST(post({ role: "reviewer", id: customer("maria").id }));
    expect(response.status).toBe(401);
  });

  it("fails without leaking why when the session secret is missing", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    expect(await read(await customerRequests.GET())).toEqual({ status: 500, body: { ok: false, code: "INTERNAL_ERROR" } });
  });
});

describe("customer requests", () => {
  it("accepts a request at once, then shows the outcome", async () => {
    llm.current = scriptedModel(
      calls(["propose_refund", { orderId: 1043, amountPence: 4200, category: "CHANGED_MIND", explanation: "SECRET", isUnsure: false }]),
      says("Refunded."),
    );
    await signInAs(customer("maria"));
    const submitted = await read(await customerRequests.POST(post({ message: "Refund 1043", customerId: customer("aisha").id })));
    expect(submitted.status).toBe(202);
    const show = async () =>
      (await read(await customerRequest.GET(new Request("http://test"), withId(submitted.body.requestId)))).body.request;

    expect(await show()).toMatchObject({ status: "OPEN", isAgentWorking: true, reply: null, actions: [] });
    await deferred[0]();
    expect(await show()).toMatchObject({
      status: "RESOLVED",
      isAgentWorking: false,
      reply: "Refunded.",
      actions: [{ type: "REFUND", orderId: 1043, amountPence: 4200, outcome: "DONE" }],
    });
  });

  it("lists the customer's orders as they are now", async () => {
    await signInAs(customer("aisha"));
    const { body } = await read(await customerRequests.GET());
    const order = (id: number) => body.orders.find(({ orderId }: { orderId: number }) => orderId === id);
    expect(order(1053)).toMatchObject({ status: "CANCELLED", refundedPence: 2200, items: [{ name: "Picture frame", quantity: 2 }] });
    expect(order(1050)).toMatchObject({ status: "PLACED", refundedPence: 0 });
    expect(order(1043)).toBeUndefined();
  });

  it("hides internal details from the customer", async () => {
    await escalate(db, pool, "james", refund(1049, 2500, { explanation: "SECRET" }));
    await signInAs(customer("james"));
    const { body } = await read(await customerRequests.GET());
    expect(body.requests[0].actions).toEqual([
      { type: "REFUND", orderId: 1049, amountPence: 2500, outcome: "WITH_OUR_TEAM" },
    ]);
    expect(JSON.stringify(body)).not.toMatch(/SECRET|FREQUENT_REFUNDS/);
  });

  it.each([["RESOLVED", "DONE"], ["CLOSED", "DECLINED"], ["FOLLOW_UP", "WITH_OUR_TEAM"]])(
    "shows how a handoff ended: %s",
    async (outcome, expected) => {
      const context = await startRun(pool, "aisha");
      await recordHandoff(db, context, { orderId: 1051, category: "REPLACEMENT", explanation: "Smashed" });
      await completeRun(pool, context);
      await signInAs(reviewer("sam"));
      await resolve(context.requestId, { note: "n", expectedStatus: "OPEN", outcome });
      await signInAs(customer("aisha"));
      const { body } = await read(await customerRequests.GET());
      expect(body.requests[0]).toMatchObject({ status: outcome, actions: [{ outcome: expected }] });
    },
  );

  it("makes someone else's request look missing", async () => {
    const { requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await signInAs(customer("aisha"));
    const theirs = await read(await customerRequest.GET(new Request("http://test"), withId(requestId)));
    const missing = await read(await customerRequest.GET(new Request("http://test"), withId(UNKNOWN_ID)));
    expect(theirs).toEqual({ status: 404, body: { ok: false, code: "REQUEST_NOT_FOUND" } });
    expect(theirs).toEqual(missing);
    const { body } = await read(await customerRequests.GET());
    expect(body.requests.map((request: { id: string }) => request.id)).not.toContain(requestId);
  });

  it.each([[{}], [{ message: "  " }], [{ message: "x".repeat(4001) }], [{ message: "a\0b" }], [undefined]])("rejects bad input", async (body) => {
    await signInAs(customer("maria"));
    expect(await read(await customerRequests.POST(post(body)))).toEqual({
      status: 400,
      body: { ok: false, code: "VALIDATION_FAILED" },
    });
  });

  it("holds the customer limit when requests arrive together", async () => {
    await signInAs(customer("maria"));
    const extra = 5;
    const responses = await times(REQUEST_LIMITS.perCustomer + extra, () => customerRequests.POST(post({ message: "Hi" })));
    expect(responses.filter((response) => response.status === 202)).toHaveLength(REQUEST_LIMITS.perCustomer);
    expect(responses.filter((response) => response.status === 429)).toHaveLength(extra);
    expect(deferred).toHaveLength(REQUEST_LIMITS.perCustomer);

    await signInAs(customer("aisha"));
    expect((await customerRequests.POST(post({ message: "Hi" }))).status).toBe(202);
  });

  it("holds the daily limit across customers", async () => {
    await pool.query(
      "INSERT INTO support_requests (customer_id, message, created_at) SELECT $1, 'x', now() - interval '1 hour' FROM generate_series(1, $2)",
      [customer("james").id, REQUEST_LIMITS.perDay],
    );
    await signInAs(customer("maria"));
    expect((await read(await customerRequests.POST(post({ message: "Hi" })))).body.code).toBe("RATE_LIMITED");
  });

  it("refunds once when 20 requests for one order run together", async () => {
    llm.current = scriptedModel(async ({ prompt }) =>
      prompt.some((message) => message.role === "tool")
        ? says("Done.")
        : calls(["propose_refund", { orderId: 1043, amountPence: 4200, category: "CHANGED_MIND", explanation: "x", isUnsure: false }]),
    );
    await signInAs(customer("maria"));
    await times(20, () => customerRequests.POST(post({ message: "Refund 1043" })));
    await Promise.all(deferred.map((work) => work()));
    expect(await countRefunds(pool, 1043)).toBe(1);
  });
});

describe("asking for a person", () => {
  const askForHelp = (id: string) => helpRoute.POST(post({}), withId(id)).then(read);
  const handoffs = async (id: string) => (await readOutcome(pool, id)).actions;

  async function answered() {
    llm.current = scriptedModel(calls(["answer_customer", { question: "Says hi" }]), says("Hello!"));
    await signInAs(customer("maria"));
    const { body } = await customerRequests.POST(post({ message: "Hi" })).then(read);
    await deferred.at(-1)?.();
    return body.requestId as string;
  }

  it("reopens an answered request once, however often it's clicked", async () => {
    const id = await answered();
    const replies = await times(10, () => askForHelp(id));
    expect(replies.map(({ status }) => status)).toEqual(Array(10).fill(200));
    expect(await handoffs(id)).toMatchObject([{ type: "HANDOFF", category: "CUSTOMER_ASKED", decision: "ESCALATE" }]);
    expect((await readOutcome(pool, id)).request).toMatchObject({ status: "OPEN", finished_at: null });
    await signInAs(reviewer("sam"));
    expect((await queue()).body.requests).toMatchObject([{ id }]);
  });

  it("sends the customer's next refund to review, like any other handoff", async () => {
    const id = await answered();
    await askForHelp(id);
    const context = await startRun(pool, "maria");
    expect(await proposeAction(db, context, refund(1043, 4200))).toMatchObject({ ok: true, decision: "ESCALATE" });
  });

  it("makes someone else's request look missing", async () => {
    const id = await answered();
    await signInAs(customer("aisha"));
    expect(await askForHelp(id)).toMatchObject({ status: 404, body: { code: "REQUEST_NOT_FOUND" } });
    expect(await handoffs(id)).toEqual([]);
  });

  it("changes nothing on a request that wasn't just answered", async () => {
    const { requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await signInAs(customer("maria"));
    expect(await askForHelp(requestId)).toMatchObject({ status: 409, body: { code: "REQUEST_ALREADY_HANDLED" } });
    expect(await handoffs(requestId)).toHaveLength(1);
  });
});

describe("queue", () => {
  const ids = (result: Awaited<ReturnType<typeof queue>>) =>
    result.body.requests.map((request: { id: string }) => request.id);

  it("opens on work that needs a human, oldest first, with reasons", async () => {
    const first = await escalate(db, pool, "maria", refund(1044, 18900));
    const handoff = await startRun(pool, "aisha");
    await recordHandoff(db, handoff, { orderId: 1051, category: "REPLACEMENT", explanation: "Smashed" });
    await completeRun(pool, handoff);
    await startRun(pool, "james");

    await signInAs(reviewer("sam"));
    const result = await queue();
    expect(ids(result)).toEqual([first.requestId, handoff.requestId]);
    expect(result.body).toMatchObject({
      tab: "NEEDS_REVIEW",
      counts: { needsReview: 2, followUp: 0 },
      requests: [
        { customerName: "Maria Lopez", actions: [{ riskFlags: ["AMOUNT_OVER_LIMIT"] }] },
        { actions: [{ type: "HANDOFF", category: "REPLACEMENT" }] },
      ],
    });
  });

  it("keeps a pending decision visible when another is sent to follow-up", async () => {
    const context = await startRun(pool, "maria");
    const first = await proposeAction(db, context, refund(1044, 18900));
    await proposeAction(db, context, refund(1045, 3000));
    await completeRun(pool, context);
    await signInAs(reviewer("sam"));
    await reject(first.ok ? first.actionId : "", { note: "Offer a repair", outcome: "FOLLOW_UP" });
    expect(ids(await queue("NEEDS_REVIEW"))).toEqual([context.requestId]);
    expect(ids(await queue("FOLLOW_UP"))).toEqual([context.requestId]);
  });

  it("sorts requests into tabs", async () => {
    const { actionId, requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await signInAs(reviewer("sam"));
    expect(ids(await queue("EXECUTED"))).not.toContain(requestId);
    await approve(actionId);
    expect(ids(await queue("EXECUTED"))[0]).toBe(requestId);
    expect(ids(await queue("ALL"))[0]).toBe(requestId);
    expect(ids(await queue("NEEDS_REVIEW"))).toEqual([]);
    expect(ids(await queue("REFUSED"))).toEqual([]);
    expect((await queue("NOPE")).status).toBe(400);
  });
});

describe("review", () => {
  it("shows facts, the claim and the trace", async () => {
    llm.current = scriptedModel(
      calls(["get_order", { orderId: 1044 }]),
      calls(["propose_refund", { orderId: 1044, amountPence: 18900, category: "CHANGED_MIND", explanation: "Wants a refund.", isUnsure: false }]),
      says("A colleague will check."),
    );
    await signInAs(customer("maria"));
    const { body } = await read(await customerRequests.POST(post({ message: "Refund 1044" })));
    await deferred[0]();
    await signInAs(reviewer("sam"));
    const detail = await read(await detailRoute.GET(new Request("http://test"), withId(body.requestId)));
    expect(detail.body.request).toMatchObject({
      message: "Refund 1044",
      customer: { name: "Maria Lopez", recentRefunds: 0 },
      orders: [{ id: 1044, version: 1, paidPence: 18900, status: "DELIVERED", items: [{ name: "Espresso machine" }] }],
      actions: [{ explanation: "Wants a refund.", riskFlags: ["AMOUNT_OVER_LIMIT"], reviewStatus: "PENDING" }],
      run: { status: "COMPLETED", toolCalls: [{ toolName: "get_order" }, { toolName: "propose_refund" }] },
    });
  });

  it("tells the second reviewer who approved it, and pays once", async () => {
    const { actionId } = await escalate(db, pool, "maria", refund(1044, 18900));
    const sam = await signInAs(reviewer("sam"));
    const priya = await signInAs(reviewer("priya"));
    browser.current = sam;
    expect(await approve(actionId)).toMatchObject({ status: 200, body: { ok: true, request: { status: "RESOLVED" } } });
    browser.current = priya;
    expect(await approve(actionId)).toMatchObject({
      status: 409,
      body: {
        code: "ESCALATION_ALREADY_HANDLED",
        request: { status: "RESOLVED", actions: [{ reviewedBy: "Sam Taylor", executionStatus: "EXECUTED" }] },
      },
    });
    expect(await countRefunds(pool, 1044)).toBe(1);
  });

  it("pays once for 20 approvals at the same moment", async () => {
    const { actionId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await signInAs(reviewer("sam"));
    const results = await times(20, () => approve(actionId));
    expect(results.filter((result) => result.status === 200)).toHaveLength(1);
    expect(results.filter((result) => result.body.code === "ESCALATION_ALREADY_HANDLED")).toHaveLength(19);
    expect(await countRefunds(pool, 1044)).toBe(1);
  });

  it("reports a saved approval as done even if it can't be read back", async () => {
    const { actionId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await signInAs(reviewer("sam"));
    vi.spyOn(db, "select").mockImplementation(() => {
      throw new Error("connection lost");
    });
    expect(await approve(actionId)).toEqual({ status: 200, body: { ok: true, request: null } });
    expect(await countRefunds(pool, 1044)).toBe(1);
  });

  it("returns the latest order when the reviewer's copy is old", async () => {
    const { actionId } = await escalate(db, pool, "maria", refund(1042, 2800));
    await pool.query("UPDATE orders SET status = 'DELIVERED', delivered_at = now() WHERE id = 1042");
    await signInAs(reviewer("sam"));
    expect(await approve(actionId, 1)).toMatchObject({
      status: 409,
      body: { code: "STALE_ORDER_VERSION", request: { orders: [{ version: 2, status: "DELIVERED" }] } },
    });
    expect((await approve(actionId, 2)).status).toBe(200);
  });

  it("rejects with a note, then resolves the follow-up", async () => {
    const { actionId, requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await signInAs(reviewer("sam"));
    expect((await reject(actionId, { note: " ", outcome: "CLOSE" })).status).toBe(400);
    expect(await reject(actionId, { note: "Offer a repair", outcome: "FOLLOW_UP" })).toMatchObject({
      body: { ok: true, request: { status: "FOLLOW_UP", handledBy: "Sam Taylor", outcomeNote: "Offer a repair" } },
    });
    const resolution = { note: "Repaired", expectedStatus: "FOLLOW_UP", outcome: "RESOLVED" };
    expect((await resolve(requestId, resolution)).body.request.status).toBe("RESOLVED");
    expect(await resolve(requestId, resolution)).toMatchObject({
      status: 409,
      body: { code: "REQUEST_ALREADY_HANDLED", request: { outcomeNote: "Repaired" } },
    });
    expect(await countRefunds(pool, 1044)).toBe(0);
  });

  it("reports unknown and malformed IDs", async () => {
    await signInAs(reviewer("sam"));
    expect(await approve(UNKNOWN_ID)).toMatchObject({ status: 404, body: { code: "ESCALATION_NOT_FOUND", request: null } });
    expect((await approve("nope")).status).toBe(400);
  });
});

describe("reset", () => {
  it("restores the demo data with samples in every queue, and keeps people signed in", async () => {
    const { actionId, requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    await signInAs(reviewer("sam"));
    await approve(actionId);
    expect((await resetRoute.POST()).status).toBe(200);
    expect(await countRefunds(pool, 1044)).toBe(0);
    expect((await readOutcome(pool, requestId)).request).toBeUndefined();
    const { rows } = await pool.query("SELECT DISTINCT status::text FROM support_requests ORDER BY 1");
    expect(rows.map(({ status }) => status)).toEqual(["CLOSED", "FOLLOW_UP", "OPEN", "RESOLVED"]);
    expect((await queue()).status).toBe(200);
  });

  it("keeps the old data if the samples can't be loaded", async () => {
    const { requestId } = await escalate(db, pool, "maria", refund(1044, 18900));
    const failing = resetDemoData(db, new Date(), async () => {
      throw new Error("Sample failed");
    });
    await expect(failing).rejects.toThrow("Sample failed");
    expect((await readOutcome(pool, requestId)).request).toMatchObject({ status: "OPEN" });
  });

  it("tries again after a deadlock with work in progress", async () => {
    // Holds a late table, then wants an early one: the reverse of the reset.
    const client = await pool.connect();
    await signInAs(reviewer("sam"));
    const attempts = vi.spyOn(db, "transaction");
    await client.query("BEGIN");
    // Makes Postgres cancel the reset, not this transaction.
    await client.query("SET LOCAL deadlock_timeout = '10s'");
    await client.query("LOCK TABLE refunds IN ACCESS SHARE MODE");
    const reset = resetRoute.POST();
    await waitForBlocked(pool, 1);
    await client.query("LOCK TABLE customers IN ACCESS SHARE MODE");
    await client.query("COMMIT");
    client.release();
    expect((await reset).status).toBe(200);
    expect(attempts).toHaveBeenCalledTimes(2);
  });
});
