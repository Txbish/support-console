import { fail, parseId, succeed, withRole, type IdContext } from "@/api/respond";
import { getDb } from "@/db";
import { failure } from "@/domain/codes";
import { findCustomerRequest } from "@/requests/customer-view";

export const GET = (_request: Request, context: IdContext) =>
  withRole("customer", async ({ id: customerId }) => {
    const request = await findCustomerRequest(getDb(), customerId, await parseId(context));
    return request ? succeed({ request }) : fail(failure("REQUEST_NOT_FOUND"));
  });
