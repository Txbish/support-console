import { after } from "next/server";
import type { Db } from "@/db/create-db";
import { supportMessageSchema } from "@/domain/support-message";
import type { AgentModel } from "./model";
import { runAgent } from "./run-agent";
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
): Promise<{ requestId: string }> {
  const message = supportMessageSchema.parse(request.message);
  const context = await createRun(db, {
    customerId: request.customerId,
    message,
    model: model.modelId,
  });
  after(() => runAgent({ db, model, context, message }));
  return { requestId: context.requestId };
}
