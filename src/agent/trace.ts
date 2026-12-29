import { eq } from "drizzle-orm";
import type { Db } from "@/db/create-db";
import { toolCalls } from "@/db/schema";
import type { ErrorCode } from "@/domain/codes";

interface ToolOutcome {
  output: object | null;
  errorCode: ErrorCode | null;
}

/** Numbers and stores one run's tool calls. */
export function createTrace(db: Db, runId: string) {
  let calls = 0;

  return {
    /**
     * Saved before the tool runs, so a crash still leaves evidence of the
     * attempt, and nothing can run that we failed to record.
     */
    async start(toolName: string, input: unknown) {
      calls += 1;
      const startedAt = performance.now();
      const [call] = await db
        .insert(toolCalls)
        .values({ runId, sequence: calls, toolName, input: input ?? {} })
        .returning({ id: toolCalls.id });

      return async (outcome: ToolOutcome) => {
        await db
          .update(toolCalls)
          .set({ ...outcome, durationMs: Math.round(performance.now() - startedAt) })
          .where(eq(toolCalls.id, call.id));
      };
    },
  };
}
export type Trace = ReturnType<typeof createTrace>;
