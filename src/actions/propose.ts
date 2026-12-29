import type { Db, Tx } from "@/db/create-db";
import { guardDuplicateRefund } from "@/db/duplicate-refund";
import { lockCustomer, lockOrder } from "@/db/locks";
import { actions } from "@/db/schema";
import { failure, type ErrorCode, type Failure, type RiskFlag } from "@/domain/codes";
import { decide, proposalAmount, type Order, type PolicyDecision } from "@/domain/policy";
import type { Handoff, Proposal } from "@/domain/proposal";
import { executeAction } from "./execute";
import { readHistory } from "./history";
import { lockActiveRun, type RunContext } from "./run-fence";

export type ProposalResult =
  | { ok: true; actionId: string; decision: "AUTO_EXECUTE" }
  | { ok: true; actionId: string; decision: "ESCALATE"; riskFlags: RiskFlag[] }
  | { ok: true; actionId: string; decision: "REFUSE"; code: ErrorCode }
  | Failure;

const proposalColumns = (context: RunContext, proposal: Proposal) => ({
  requestId: context.requestId,
  runId: context.runId,
  type: proposal.type,
  category: proposal.type === "REFUND" ? proposal.category : "CANCELLATION",
  explanation: proposal.explanation,
});

function outcomeColumns(decision: PolicyDecision, now: Date) {
  switch (decision.decision) {
    case "AUTO_EXECUTE":
      return { decision: decision.decision, executionStatus: "EXECUTED" as const, executedAt: now };
    case "ESCALATE":
      return {
        decision: decision.decision,
        riskFlags: decision.riskFlags,
        reviewStatus: "PENDING" as const,
      };
    case "REFUSE":
      return { decision: decision.decision, errorCode: decision.code };
  }
}

async function recordDecision(
  tx: Tx,
  context: RunContext,
  proposal: Proposal,
  order: Order | undefined,
  decision: PolicyDecision,
  now: Date,
): Promise<string> {
  const [action] = await tx
    .insert(actions)
    .values({
      ...proposalColumns(context, proposal),
      ...outcomeColumns(decision, now),
      // An unknown order ID can't be stored here; the tool call records it.
      orderId: order?.id ?? null,
      amountPence: order
        ? proposalAmount(order, proposal)
        : proposal.type === "REFUND"
          ? proposal.amountPence
          : null,
    })
    .returning({ id: actions.id });
  return action.id;
}

/** Decides a proposal and, only if every check passes, executes it. */
export async function proposeAction(
  db: Db,
  context: RunContext,
  proposal: Proposal,
  now = new Date(),
): Promise<ProposalResult> {
  return guardDuplicateRefund(() =>
    db.transaction((tx) => decideAndExecute(tx, context, proposal, now)),
  );
}

async function decideAndExecute(
  tx: Tx,
  context: RunContext,
  proposal: Proposal,
  now: Date,
): Promise<ProposalResult> {
  await lockCustomer(tx, context.customerId);
  const order = await lockOrder(tx, proposal.orderId, context.customerId);
  if (!(await lockActiveRun(tx, context))) return failure("AGENT_RUN_EXPIRED");

  const decision: PolicyDecision = order
    ? decide(
        order,
        proposal,
        await readHistory(tx, context.customerId, order.id, context.requestId, now),
        now,
      )
    : { decision: "REFUSE", code: "ORDER_NOT_FOUND" };

  const actionId = await recordDecision(tx, context, proposal, order, decision, now);
  if (order && decision.decision === "AUTO_EXECUTE") {
    const { type } = proposal;
    const amountPence = proposalAmount(order, proposal);
    await executeAction(tx, order, { id: actionId, type, amountPence }, now);
  }
  return { ok: true, actionId, ...decision };
}

/** Passes a request to a human when there is nothing for code to execute. */
export async function recordHandoff(
  db: Db,
  context: RunContext,
  handoff: Handoff,
): Promise<{ ok: true; actionId: string } | Failure> {
  return db.transaction(async (tx) => {
    await lockCustomer(tx, context.customerId);
    const order =
      handoff.orderId === null
        ? undefined
        : await lockOrder(tx, handoff.orderId, context.customerId);
    if (!(await lockActiveRun(tx, context))) return failure("AGENT_RUN_EXPIRED");

    const [action] = await tx
      .insert(actions)
      .values({
        requestId: context.requestId,
        runId: context.runId,
        orderId: order?.id ?? null,
        type: "HANDOFF",
        category: handoff.category,
        explanation: handoff.explanation,
        decision: "ESCALATE",
      })
      .returning({ id: actions.id });
    return { ok: true, actionId: action.id };
  });
}
