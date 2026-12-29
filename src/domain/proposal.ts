import { z } from "zod";

export const REFUND_CATEGORIES = [
  "CHANGED_MIND",
  "DAMAGED",
  "NOT_RECEIVED",
  "WRONG_ITEM",
  "OTHER",
] as const;

const MAX_EXPLANATION_LENGTH = 2000;
/** Largest value a Postgres integer column can hold. */
const MAX_INTEGER = 2_147_483_647;

const positiveInteger = z.int().positive().max(MAX_INTEGER);
const explanation = z.string().trim().min(1).max(MAX_EXPLANATION_LENGTH);

const shared = {
  orderId: positiveInteger,
  explanation,
  /** The agent's own doubt. True always escalates. */
  isUnsure: z.boolean(),
};

export const refundProposalSchema = z.object({
  type: z.literal("REFUND"),
  amountPence: positiveInteger,
  category: z.enum(REFUND_CATEGORIES),
  ...shared,
});

/** No amount: a cancellation always returns the full payment. */
export const cancellationProposalSchema = z.object({
  type: z.literal("CANCELLATION"),
  ...shared,
});

export const proposalSchema = z.discriminatedUnion("type", [
  refundProposalSchema,
  cancellationProposalSchema,
]);
export type Proposal = z.infer<typeof proposalSchema>;

/** Written by code, never by the agent, when a run ends without a clean result. */
export const AGENT_STOPPED_CATEGORY = "AGENT_STOPPED";

/** Written by code when a customer wants a person after the agent's answer. */
export const CUSTOMER_ASKED_CATEGORY = "CUSTOMER_ASKED";

/** The agent didn't choose these, so they say nothing about what the customer claims. */
export const SYSTEM_HANDOFF_CATEGORIES: readonly string[] = [AGENT_STOPPED_CATEGORY, CUSTOMER_ASKED_CATEGORY];

/** Not saved as the answer: that is the agent's final reply, which the customer sees. */
export const answerSchema = z.object({
  question: z.string().trim().min(1).max(MAX_EXPLANATION_LENGTH),
});

export const HANDOFF_CATEGORIES = ["REPLACEMENT", "UNCLEAR", "OTHER"] as const;

export const handoffSchema = z.object({
  orderId: positiveInteger.nullable(),
  category: z.enum(HANDOFF_CATEGORIES),
  explanation,
});
export type Handoff = z.infer<typeof handoffSchema>;
