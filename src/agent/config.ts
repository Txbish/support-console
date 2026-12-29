/**
 * Each limit sits inside the next: a step ends before the run does, and the
 * route that hosts the run needs a `maxDuration` longer than `runTimeoutMs`.
 */
export const AGENT = {
  maxSteps: 8,
  /** One reply can hold many calls, so steps alone don't limit them. */
  maxToolCalls: 15,
  maxRetries: 2,
  /** One model reply and its tool calls, including retries. */
  stepTimeoutMs: 30_000,
  runTimeoutMs: 90_000,
  /** A run can miss two heartbeats before it counts as dead. */
  leaseSeconds: 45,
  heartbeatMs: 15_000,
  recoveryBatchSize: 50,
} as const;
