/** Shared by the API, agent and tools. The UI reacts to these, never to messages. */
export const ERROR_CODES = [
  "ORDER_NOT_FOUND",
  "ORDER_ALREADY_REFUNDED",
  "ORDER_ALREADY_CANCELLED",
  "ORDER_SHIPPED",
  "ORDER_NOT_SHIPPED",
  "REFUND_EXCEEDS_PAYMENT",
  "STALE_ORDER_VERSION",
  "ESCALATION_NOT_FOUND",
  "ESCALATION_ALREADY_HANDLED",
  "REQUEST_NOT_FOUND",
  "REQUEST_ALREADY_HANDLED",
  "REQUEST_AWAITING_DECISION",
  "AGENT_RUN_EXPIRED",
  "AGENT_STEP_LIMIT",
  /** The agent crashed, or its reply was cut off. Details are in the server log. */
  "AGENT_FAILED",
  "PROVIDER_TIMEOUT",
  "RATE_LIMITED",
  "VALIDATION_FAILED",
  "UNAUTHORIZED",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Why a valid action needs a human. These explain escalations; they aren't errors. */
export const RISK_FLAGS = [
  "AMOUNT_OVER_LIMIT",
  "PARTIAL_REFUND",
  "NOT_DELIVERED",
  "OUTSIDE_RETURN_WINDOW",
  "FREQUENT_REFUNDS",
  "RECENT_HANDOFF",
  "AWAITING_REVIEW",
  "PREVIOUSLY_REJECTED",
  "PREVIOUSLY_HANDLED",
  "DAMAGE_CLAIM",
  "NOT_RECEIVED_CLAIM",
  "WRONG_ITEM_CLAIM",
  "UNCLEAR_REASON",
  "AGENT_UNSURE",
  "TRIED_AFTER_REFUSAL",
] as const;
export type RiskFlag = (typeof RISK_FLAGS)[number];

export type Failure = { ok: false; code: ErrorCode };
export const failure = (code: ErrorCode): Failure => ({ ok: false, code });
