import { after } from "next/server";
import type { Db } from "@/db/create-db";
import { failure, type Failure } from "@/domain/codes";
import { supportMessageSchema } from "@/domain/support-message";
import type { AgentModel } from "./model";
import { runAgent } from "./run-agent";
import { isWithinLimits } from "./rate-limit";
import { createRun } from "./run-lifecycle";

/**
 * Saves a request, then runs the agent once the response has been sent.
 * `customerId` must come from the session. The calling route needs a
 * `maxDuration` longer than `AGENT.runTimeoutMs`.
 */
export async function submitRequest(
  db: Db,
  model: AgentModel,
  request: { customerId: string; message: string },
): Promise<{ ok: true; requestId: string } | Failure> {
  const { customerId } = request;
  const message = supportMessageSchema.parse(request.message);
  const context = await db.transaction(async (tx) => {
    if (!(await isWithinLimits(tx, customerId))) return null;
    return createRun(tx, { customerId, message, model: model.modelId });
  });
  if (!context) return failure("RATE_LIMITED");

  after(() => runAgent({ db, model, context, message }));
  return { ok: true, requestId: context.requestId };
}
