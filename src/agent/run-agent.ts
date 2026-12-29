import { generateText, isStepCount, type FinishReason } from "ai";
import type { RunContext } from "@/actions/run-fence";
import type { Db } from "@/db/create-db";
import type { ErrorCode } from "@/domain/codes";
import { describeError } from "@/domain/describe-error";
import { AGENT } from "./config";
import { customerReply } from "./customer-reply";
import { AGENT_INSTRUCTIONS } from "./instructions";
import type { AgentModel } from "./model";
import { finishRun, renewLease, type RunResult } from "./run-lifecycle";
import { createAgentTools } from "./tools";
import { createTrace, type Trace } from "./trace";

export interface AgentJob {
  db: Db;
  model: AgentModel;
  context: RunContext;
  message: string;
  /** Shortened in tests. */
  limits?: Partial<Record<"stepTimeoutMs" | "runTimeoutMs" | "heartbeatMs", number>>;
}

/** Why a run was ended early. */
class RunStopped extends Error {
  constructor(
    readonly code: ErrorCode,
    cause?: unknown,
  ) {
    super(`Agent run stopped: ${code}`, { cause });
  }
}

/** Our own stops arrive as RunStopped, so any other abort is an SDK timeout. */
function errorCodeFor(error: unknown): ErrorCode {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (current instanceof RunStopped) return current.code;
    if (current.name === "TimeoutError" || current.name === "AbortError") return "PROVIDER_TIMEOUT";
  }
  return "AGENT_FAILED";
}

/** Rejects when the signal aborts, even if the work it covers ignores the signal. */
function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

/** Keeps the lease alive. Stops the run if the lease is lost. */
function startHeartbeat(db: Db, context: RunContext, everyMs: number, onLost: () => void) {
  const timer = setInterval(() => {
    renewLease(db, context).then(
      (isOurs) => {
        if (!isOurs) onLost();
      },
      // Not fatal: the next beat may work, and if none do the lease expires.
      (error: unknown) => console.error("Could not renew an agent lease.", { runId: context.runId, error: describeError(error) }),
    );
  }, everyMs);
  return () => clearInterval(timer);
}

/** The SDK answers malformed calls itself, so they never reach our tools. */
async function recordInvalidCalls(
  trace: Trace,
  calls: readonly { toolName: string; input: unknown; invalid?: boolean }[],
) {
  for (const call of calls.filter(({ invalid }) => invalid)) {
    const finish = await trace.start(call.toolName, call.input);
    await finish({ output: null, errorCode: "VALIDATION_FAILED" });
  }
}

function toRunResult(lastStep: {
  finishReason: FinishReason;
  text: string;
  toolCalls: readonly unknown[];
}): RunResult {
  // Still calling tools means the step limit cut it off. Check the calls
  // themselves too: some providers report "stop" alongside them.
  if (lastStep.finishReason === "tool-calls" || lastStep.toolCalls.length > 0) {
    return { ok: false, code: "AGENT_STEP_LIMIT" };
  }
  // Anything else, such as a length limit, may have cut off an action.
  if (lastStep.finishReason !== "stop") return { ok: false, code: "AGENT_FAILED" };
  return { ok: true, response: customerReply(lastStep.text) };
}

async function runLoop(job: AgentJob): Promise<RunResult> {
  const { db, model, context, message } = job;
  const limits = { ...AGENT, ...job.limits };
  const stop = new AbortController();
  const stopRun = (code: ErrorCode, cause?: unknown) => stop.abort(new RunStopped(code, cause));
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(limits.runTimeoutMs)]);
  const trace = createTrace(db, context.runId);

  const stopHeartbeat = startHeartbeat(db, context, limits.heartbeatMs, () =>
    stopRun("AGENT_RUN_EXPIRED"),
  );
  try {
    const loop = generateText({
      model,
      instructions: AGENT_INSTRUCTIONS,
      prompt: message,
      tools: createAgentTools({ db, context, trace, stopRun }),
      stopWhen: isStepCount(limits.maxSteps),
      // Later calls must see what earlier ones did, and the trace keeps their order.
      toolCallConcurrency: 1,
      maxRetries: limits.maxRetries,
      timeout: { stepMs: limits.stepTimeoutMs },
      abortSignal: signal,
      onStepEnd: async ({ toolCalls }) => {
        // The SDK swallows errors from callbacks, so handle them here.
        await recordInvalidCalls(trace, toolCalls).catch((error: unknown) =>
          stopRun("AGENT_FAILED", error),
        );
      },
    });
    // Without the race, a stuck database call could keep a dead run's lease alive.
    const result = await Promise.race([loop, rejectOnAbort(signal)]);
    signal.throwIfAborted();
    return toRunResult(result.finalStep);
  } catch (error) {
    // The reason we aborted says more than the error it caused.
    const code = errorCodeFor(signal.aborted ? signal.reason : error);
    console.error("Agent run failed.", { runId: context.runId, code, error: describeError(error) });
    return { ok: false, code };
  } finally {
    stopHeartbeat();
  }
}

/**
 * Runs the agent for one request and always records how it ended. If even that
 * fails, the lease expires and recovery hands the request to a human.
 */
export async function runAgent(job: AgentJob): Promise<void> {
  const { runId } = job.context;
  try {
    const result = await runLoop(job);
    if (!(await finishRun(job.db, job.context, result))) {
      console.warn("Agent run was no longer active when it finished.", { runId });
    }
  } catch (error) {
    console.error("Could not record how an agent run ended.", { runId, error: describeError(error) });
  }
}
