/**
 * Each limit sits inside the next: a step ends before the run does, and the
 * route that hosts the run needs a `maxDuration` longer than `runTimeoutMs`.
 */
export const AGENT = {
  maxSteps: 8,
  /** One reply can hold many calls, so steps alone don't limit them. */
  maxToolCalls: 15,
  /** Waits of 2, 4, 8 and 16 seconds, to outlast most per-minute rate limits. */
  maxRetries: 4,
  /** One model reply and its tool calls, including retries. */
  stepTimeoutMs: 60_000,
  runTimeoutMs: 90_000,
  /** A run can miss two heartbeats before it counts as dead. */
  leaseSeconds: 45,
  heartbeatMs: 15_000,
  recoveryBatchSize: 50,
} as const;
