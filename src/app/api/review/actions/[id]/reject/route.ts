import { rejectEscalation } from "@/actions/review";
import { parseBody, parseId, withRole, type IdContext } from "@/api/respond";
import { reviewResponse } from "@/api/review-response";
import { getDb } from "@/db";
import { rejectionSchema } from "@/domain/review-input";

export const POST = (request: Request, context: IdContext) =>
  withRole("reviewer", async ({ id: reviewerId }) => {
    const actionId = await parseId(context);
    const input = await parseBody(request, rejectionSchema);
    const result = await rejectEscalation(getDb(), { ...input, actionId, reviewerId });
    return reviewResponse(getDb(), result, { actionId });
  });
