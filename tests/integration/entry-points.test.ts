import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/internal/recover-runs/route";
import { getAgentModel } from "@/agent/model";
import { submitRequest } from "@/agent/submit-request";
import { resetDemoData } from "@/db/seed";
import { CUSTOMERS } from "@/db/seed-data";
import { expireLease, readOutcome } from "../helpers/agent";
import { startRun } from "../helpers/fixtures";
import { says, scriptedModel } from "../helpers/scripted-model";
import { createTestDb } from "../helpers/test-db";

const deferred = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => deferred.push(work) }));

const { db, pool } = createTestDb();
vi.mock("@/db", () => ({ getDb: () => db }));

beforeEach(async () => {
  deferred.length = 0;
  await resetDemoData(db);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => pool.end());

describe("submitRequest", () => {
  const customerId = CUSTOMERS.maria.id;

  it("saves the request before the agent starts", async () => {
    const submitted = await submitRequest(db, scriptedModel(says("Hello")), { customerId, message: "  Hi  " });
    if (!submitted.ok) throw new Error(submitted.code);
    const { requestId } = submitted;
    expect(await readOutcome(pool, requestId)).toMatchObject({
      request: { status: "OPEN", message: "Hi", customer_id: customerId },
      run: { status: "PROCESSING" },
    });
    await deferred[0]();
    expect((await readOutcome(pool, requestId)).run.status).toBe("COMPLETED");
  });

  it.each([["empty", "   "], ["too long", "x".repeat(4001)]])("rejects a message that is %s", async (_name, message) => {
    await expect(submitRequest(db, scriptedModel(says("")), { customerId, message })).rejects.toThrow();
    expect(deferred).toHaveLength(0);
  });
});

describe("POST /api/internal/recover-runs", () => {
  const secret = "s".repeat(32);
  const call = (authorization?: string) =>
    POST(new Request("http://test", { method: "POST", headers: authorization ? { authorization } : {} }));

  it("recovers runs for the scheduler", async () => {
    vi.stubEnv("RECOVERY_SECRET", secret);
    await expireLease(pool, (await startRun(pool, "maria")).runId);
    const response = await call(`Bearer ${secret}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, recovered: 1, failed: 0 });
  });

  it.each([
    ["no header", secret, undefined],
    ["a wrong secret", secret, "Bearer nope"],
    ["an unset secret", "", "Bearer "],
    ["a short secret", "short", "Bearer short"],
  ])("rejects %s", async (_name, configured, header) => {
    vi.stubEnv("RECOVERY_SECRET", configured);
    const response = await call(header);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, code: "UNAUTHORIZED" });
  });
});

describe("getAgentModel", () => {
  it("uses the configured provider", () => {
    vi.stubEnv("LLM_BASE_URL", "https://llm.example/v1");
    vi.stubEnv("LLM_API_KEY", "key");
    vi.stubEnv("LLM_MODEL", "some/model");
    expect(getAgentModel().modelId).toBe("some/model");
  });

  it("names what is missing without printing values", () => {
    vi.stubEnv("LLM_BASE_URL", "not-a-url-secret");
    vi.stubEnv("LLM_API_KEY", "");
    vi.stubEnv("LLM_MODEL", "m");
    expect(() => getAgentModel()).toThrow(/^Missing or invalid: LLM_BASE_URL, LLM_API_KEY\. See/);
  });
});
