import { resolveRequest } from "@/actions/review";
import { parseBody, parseId, withRole, type IdContext } from "@/api/respond";
import { reviewResponse } from "@/api/review-response";
import { getDb } from "@/db";
import { resolutionSchema } from "@/domain/review-input";

export const POST = (request: Request, context: IdContext) =>
  withRole("reviewer", async ({ id: reviewerId }) => {
    const requestId = await parseId(context);
    const input = await parseBody(request, resolutionSchema);
    const result = await resolveRequest(getDb(), { ...input, requestId, reviewerId });
    return reviewResponse(getDb(), result, { requestId });
  });
