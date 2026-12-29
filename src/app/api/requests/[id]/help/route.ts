import { askForPerson } from "@/actions/answer";
import { fail, parseId, succeed, withRole, type IdContext } from "@/api/respond";
import { getDb } from "@/db";

/** "I still need help", after the agent only answered. Safe to send twice. */
export const POST = (_request: Request, context: IdContext) =>
  withRole("customer", async ({ id: customerId }) => {
    const result = await askForPerson(getDb(), { customerId, requestId: await parseId(context) });
    return result.ok ? succeed({}) : fail(result);
  });
