import { APICallError, RetryError } from "ai";
import { DrizzleQueryError } from "drizzle-orm";
import { expect, it } from "vitest";
import { describeError } from "@/domain/describe-error";

it("keeps the database's reason but not the query parameters", () => {
  const error = new DrizzleQueryError("INSERT", ["PRIVATE"], new Error("connection lost"));
  expect(describeError(error)).toEqual({ name: "Error", message: "connection lost" });
});

it("keeps the provider's status but not its response", () => {
  const cause = new APICallError({
    message: "Bad request", url: "http://llm", requestBodyValues: { m: "PRIVATE" }, statusCode: 400, responseBody: "PRIVATE",
  });
  const summary = describeError(new RetryError({ message: "x", reason: "maxRetriesExceeded", errors: [cause] }));
  expect(summary).toMatchObject({ message: "Bad request", statusCode: 400 });
  expect(JSON.stringify(summary)).not.toContain("PRIVATE");
});

it("copes with things that aren't errors", () => {
  expect(describeError("PRIVATE")).toEqual({ name: "string" });
});
