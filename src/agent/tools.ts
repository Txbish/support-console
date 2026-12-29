import { tool } from "ai";
import { z } from "zod";
import { recordAnswer } from "@/actions/answer";
import { proposeAction, recordHandoff, type ProposalResult } from "@/actions/propose";
import type { RunContext } from "@/actions/run-fence";
import type { Db } from "@/db/create-db";
import { failure, type ErrorCode, type Failure } from "@/domain/codes";
import {
  answerSchema,
  cancellationProposalSchema,
  handoffSchema,
  refundProposalSchema,
  type Proposal,
} from "@/domain/proposal";
import { findOrder, listOrders, logIfOwnedBySomeoneElse } from "./order-lookup";
import { AGENT } from "./config";
import type { Trace } from "./trace";

type ToolResult = { ok: true; [key: string]: unknown } | (Failure & { next?: string });

/** Ends the run at once. Used when continuing can't be right. */
export type StopRun = (code: ErrorCode, cause?: unknown) => void;

interface ToolDependencies {
  db: Db;
  /** From the session. No tool accepts a customer ID. */
  context: RunContext;
  trace: Trace;
  stopRun: StopRun;
}

const FINAL = "This is final. Tell the customer why. Don't propose anything else for this order.";

/** Said here as well as in the prompt, because models follow it best at the moment it applies. */
const NEXT_STEP: Partial<Record<ErrorCode, string>> = {
  ORDER_ALREADY_REFUNDED: FINAL,
  ORDER_ALREADY_CANCELLED: FINAL,
  ORDER_SHIPPED: FINAL,
  REFUND_EXCEEDS_PAYMENT: FINAL,
  ORDER_NOT_SHIPPED: "Propose a cancellation instead. It returns the customer's money.",
};

/**
 * What the agent learns about a proposal. Risk flags stay out: they would tell
 * the agent, and so the customer, how to word a request to avoid review.
 */
function describeProposal(result: ProposalResult): ToolResult {
  if (!result.ok) return result;
  switch (result.decision) {
    case "AUTO_EXECUTE":
      return { ok: true, outcome: "EXECUTED" };
    case "ESCALATE":
      return { ok: true, outcome: "SENT_TO_HUMAN" };
    case "REFUSE":
      return { ...failure(result.code), next: NEXT_STEP[result.code] };
  }
}

export function createAgentTools({ db, context, trace, stopRun }: ToolDependencies) {
  let callCount = 0;

  /** Records the call, and stops the run if it crashed or lost its lease. */
  async function run(
    toolName: string,
    input: { orderId?: number | null; question?: string },
    execute: () => Promise<ToolResult>,
  ): Promise<ToolResult> {
    callCount += 1;
    if (callCount > AGENT.maxToolCalls) {
      stopRun("AGENT_STEP_LIMIT");
      return failure("AGENT_STEP_LIMIT");
    }
    try {
      const finish = await trace.start(toolName, input);
      const result = await execute().catch(async (error: unknown) => {
        await finish({ output: null, errorCode: "AGENT_FAILED" });
        throw error;
      });
      await finish({ output: result, errorCode: result.ok ? null : result.code });

      // A handoff succeeds even when its order doesn't match, so always check it.
      const mayBeUnowned = toolName === "escalate_to_human" || (!result.ok && result.code === "ORDER_NOT_FOUND");
      if (mayBeUnowned && input.orderId) {
        await logIfOwnedBySomeoneElse(db, context.customerId, input.orderId);
      }
      if (!result.ok && result.code === "AGENT_RUN_EXPIRED") stopRun(result.code);
      return result;
    } catch (error) {
      // The error may hold SQL and customer data, so the model never sees it.
      stopRun("AGENT_FAILED", error);
      return failure("AGENT_FAILED");
    }
  }

  const propose = async (proposal: Proposal) =>
    describeProposal(await proposeAction(db, context, proposal));

  return {
    list_my_orders: tool({
      description: "Lists the customer's most recent orders, newest first.",
      inputSchema: z.object({}),
      execute: (input) => run("list_my_orders", input, () => listOrders(db, context.customerId)),
    }),
    get_order: tool({
      description: "Gets one of the customer's orders by its ID.",
      inputSchema: refundProposalSchema.pick({ orderId: true }),
      execute: (input) =>
        run("get_order", input, () => findOrder(db, context.customerId, input.orderId)),
    }),
    propose_refund: tool({
      description:
        "Proposes a refund for an order that has shipped. The store decides whether it runs, needs a human, or is refused, and returns what happened.",
      inputSchema: refundProposalSchema.omit({ type: true }),
      execute: (input) => run("propose_refund", input, () => propose({ type: "REFUND", ...input })),
    }),
    propose_cancellation: tool({
      description:
        "Proposes cancelling an order that has not shipped, with a full refund. The store decides whether it runs, needs a human, or is refused, and returns what happened.",
      inputSchema: cancellationProposalSchema.omit({ type: true }),
      execute: (input) =>
        run("propose_cancellation", input, () => propose({ type: "CANCELLATION", ...input })),
    }),
    answer_customer: tool({
      description:
        "Records that this message only needed an answer: a greeting, or a question that the order tools answer in full. Then write the answer as your final reply. Never use it if the customer wants anything done, reports a problem, or you can't answer fully.",
      inputSchema: answerSchema,
      execute: (input) =>
        run("answer_customer", input, async () => {
          const result = await recordAnswer(db, context);
          return result.ok ? { ok: true, outcome: "ANSWERED" } : result;
        }),
    }),
    escalate_to_human: tool({
      description:
        "Passes the request to a person. Use it for replacements, unclear requests, and anything the other tools can't do. Use null for orderId if you don't know the order, or if the number and the item they describe don't match.",
      inputSchema: handoffSchema,
      execute: (input) =>
        run("escalate_to_human", input, async () => {
          const result = await recordHandoff(db, context, input);
          return result.ok ? { ok: true, outcome: "SENT_TO_HUMAN" } : result;
        }),
    }),
  };
}
