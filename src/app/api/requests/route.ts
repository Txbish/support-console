import { z } from "zod";
import { getAgentModel } from "@/agent/model";
import { listOrders } from "@/agent/order-lookup";
import { submitRequest } from "@/agent/submit-request";
import { fail, parseBody, succeed, withRole } from "@/api/respond";
import { getDb } from "@/db";
import { supportMessageSchema } from "@/domain/support-message";
import { listCustomerRequests } from "@/requests/customer-view";

/** The agent runs after the response, within this limit. Keep it above AGENT.runTimeoutMs. */
export const maxDuration = 120;

const submissionSchema = z.object({ message: supportMessageSchema });

export const GET = () =>
  withRole("customer", async ({ id }) => {
    const [requests, { orders }] = await Promise.all([listCustomerRequests(getDb(), id), listOrders(getDb(), id)]);
    return succeed({ requests, orders });
  });

export const POST = (request: Request) =>
  withRole("customer", async ({ id }) => {
    const { message } = await parseBody(request, submissionSchema);
    const result = await submitRequest(getDb(), getAgentModel(), { customerId: id, message });
    return result.ok ? succeed({ requestId: result.requestId }, 202) : fail(result);
  });
