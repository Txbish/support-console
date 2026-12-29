import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proposeAction } from "@/actions/propose";
import { rejectEscalation } from "@/actions/review";
import { runAgent } from "@/agent/run-agent";
import { createRun, finishRun, recoverExpiredRuns, renewLease } from "@/agent/run-lifecycle";
import { resetDemoData } from "@/db/seed";
import { CUSTOMERS, REVIEWERS } from "@/db/seed-data";
import { expireLease, handle, readOutcome } from "../helpers/agent";
import { countRefunds, refund, startRun, times, whileUncommitted } from "../helpers/fixtures";
import { calls, hangs, says, scriptedModel } from "../helpers/scripted-model";
import { createTestDb } from "../helpers/test-db";

const { db, pool } = createTestDb();
beforeEach(async () => {
  await resetDemoData(db);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => pool.end());

const expiredRun = async () => {
  const context = await startRun(pool, "maria");
  await expireLease(pool, context.runId);
  return context;
};

describe("recovery", () => {
  it("hands a dead run to a human and invalidates its worker", async () => {
    const context = await expiredRun();
    expect(await recoverExpiredRuns(db)).toEqual({ recovered: 1, failed: 0 });

    const { run, request, actions } = await readOutcome(pool, context.requestId);
    expect(run).toMatchObject({ status: "EXPIRED", attempt: 2, error_code: "AGENT_RUN_EXPIRED" });
    expect(request.status).toBe("OPEN");
    expect(actions).toMatchObject([{ type: "HANDOFF", category: "AGENT_STOPPED" }]);

    const expired = { ok: false, code: "AGENT_RUN_EXPIRED" };
    expect(await proposeAction(db, context, refund(1043, 4200))).toEqual(expired);
    expect(await finishRun(db, context, { ok: true, response: "late" })).toBe(false);
  });

  it("still involves a human if the dead run had already refunded", async () => {
    const context = await startRun(pool, "maria");
    await proposeAction(db, context, refund(1043, 4200));
    await expireLease(pool, context.runId);
    await recoverExpiredRuns(db);
    const { request, actions } = await readOutcome(pool, context.requestId);
    expect(request.status).toBe("OPEN");
    expect(actions.map((action) => action.type)).toEqual(["REFUND", "HANDOFF"]);
  });

  it("leaves live and finished runs alone", async () => {
    await startRun(pool, "maria");
    await handle(db, pool, "maria", "Hi", scriptedModel(says("Hello")));
    expect(await recoverExpiredRuns(db)).toEqual({ recovered: 0, failed: 0 });
  });

  it("recovers each run once when called many times together", async () => {
    const context = await expiredRun();
    const results = await times(10, () => recoverExpiredRuns(db));
    expect(results.reduce((sum, result) => sum + result.recovered, 0)).toBe(1);
    expect((await readOutcome(pool, context.requestId)).actions).toHaveLength(1);
  });

  it("carries on past a run it can't recover", async () => {
    const stuck = await expiredRun();
    const other = await expiredRun();
    // Reject one run's handoff only.
    await pool.query(
      `ALTER TABLE actions ADD CONSTRAINT test_block CHECK (run_id <> '${stuck.runId}')`,
    );
    try {
      expect(await recoverExpiredRuns(db)).toEqual({ recovered: 1, failed: 1 });
      expect((await readOutcome(pool, other.requestId)).run.status).toBe("EXPIRED");
      expect((await readOutcome(pool, stuck.requestId)).run.status).toBe("PROCESSING");
    } finally {
      await pool.query("ALTER TABLE actions DROP CONSTRAINT test_block");
    }
  });
});

it("credits a review made while the agent was still running", async () => {
  const context = await startRun(pool, "maria");
  const proposal = await proposeAction(db, context, refund(1044, 18_900));
  if (!proposal.ok) throw new Error("Expected an escalation");
  await rejectEscalation(db, { actionId: proposal.actionId, reviewerId: REVIEWERS.sam.id, note: "No.", outcome: "CLOSE" });
  await finishRun(db, context, { ok: true, response: "Ok" });
  expect((await readOutcome(pool, context.requestId)).request).toMatchObject({
    status: "CLOSED",
    handled_by: REVIEWERS.sam.id,
    outcome_note: "No.",
  });
});

describe("leases", () => {
  it("renews a live lease but never revives an expired one", async () => {
    const live = await startRun(pool, "maria");
    expect(await renewLease(db, live)).toBe(true);
    expect(await renewLease(db, await expiredRun())).toBe(false);
  });

  it("keeps renewing while the agent works", async () => {
    const context = await createRun(db, { customerId: CUSTOMERS.maria.id, message: "Hi", model: "m" });
    const before = (await readOutcome(pool, context.requestId)).run;
    const slow = scriptedModel(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return says("Hello");
    });
    await runAgent({ db, model: slow, context, message: "Hi", limits: { heartbeatMs: 20 } });
    const after = (await readOutcome(pool, context.requestId)).run;
    expect(after.status).toBe("COMPLETED");
    expect(after.lease_expires_at.getTime()).toBeGreaterThan(before.lease_expires_at.getTime());
  });

  it("stops the agent when its lease is lost", async () => {
    const context = await createRun(db, { customerId: CUSTOMERS.maria.id, message: "Hi", model: "m" });
    const running = runAgent({ db, model: scriptedModel(hangs), context, message: "Hi", limits: { heartbeatMs: 20 } });
    await expireLease(pool, context.runId);
    await running;
    expect((await readOutcome(pool, context.requestId)).run.status).toBe("PROCESSING");
    expect(await recoverExpiredRuns(db)).toEqual({ recovered: 1, failed: 0 });
  });

  it("refuses the refund when recovery wins halfway through a run", async () => {
    const context = await createRun(db, { customerId: CUSTOMERS.maria.id, message: "Hi", model: "m" });
    const model = scriptedModel(
      async () => {
        await expireLease(pool, context.runId);
        await recoverExpiredRuns(db);
        return calls([
          "propose_refund",
          { orderId: 1043, amountPence: 4200, category: "CHANGED_MIND", explanation: "x", isUnsure: false },
        ]);
      },
      says("Refunded"),
    );
    await runAgent({ db, model, context, message: "Hi" });
    const { run, trace } = await readOutcome(pool, context.requestId);
    expect(run).toMatchObject({ status: "EXPIRED", final_response: null });
    expect(trace).toMatchObject([{ error_code: "AGENT_RUN_EXPIRED" }]);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await countRefunds(pool, 1043)).toBe(0);
  });

  it("blocks a refund still in progress when its run is marked failed", async () => {
    const context = await startRun(pool, "maria");
    const late = await whileUncommitted(
      pool,
      "UPDATE agent_runs SET status = 'FAILED', finished_at = now() WHERE id = $1",
      [context.runId],
      1,
      () => proposeAction(db, context, refund(1043, 4200)),
    );
    expect(late).toEqual({ ok: false, code: "AGENT_RUN_EXPIRED" });
    expect(await countRefunds(pool, 1043)).toBe(0);
  });
});
