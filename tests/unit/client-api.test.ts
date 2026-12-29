import { afterEach, expect, it, vi } from "vitest";
import { fetchDetail, sendReview } from "@/client/api";

const answer = (body: BodyInit, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
const approve = () => sendReview({ kind: "approve", actionId: "a1", expectedOrderVersion: 1 });

afterEach(() => vi.unstubAllGlobals());

it("returns a conflict with its current state instead of throwing", async () => {
  answer(JSON.stringify({ ok: false, code: "ESCALATION_ALREADY_HANDLED", request: { id: "r1" } }), 409);
  expect(await approve()).toMatchObject({ ok: false, code: "ESCALATION_ALREADY_HANDLED", request: { id: "r1" } });
});

it.each([
  ["a server error", JSON.stringify({ ok: false, code: "INTERNAL_ERROR" }), 500],
  ["a gateway's HTML page", "<h1>Bad gateway</h1>", 502],
  ["JSON that isn't ours", JSON.stringify({ message: "Forbidden" }), 403],
])("treats %s as an unknown outcome", async (_name, body, status) => {
  answer(body, status);
  await expect(approve()).rejects.toMatchObject({ code: "NO_RESPONSE" });
});

it("treats a dropped connection as an unknown outcome", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
  await expect(approve()).rejects.toMatchObject({ code: "NO_RESPONSE" });
});

it("throws the code when a read fails", async () => {
  answer(JSON.stringify({ ok: false, code: "REQUEST_NOT_FOUND" }), 404);
  await expect(fetchDetail("r1")).rejects.toMatchObject({ code: "REQUEST_NOT_FOUND" });
});
