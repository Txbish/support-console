import { fail, parseId, succeed, withRole, type IdContext } from "@/api/respond";
import { getDb } from "@/db";
import { failure } from "@/domain/codes";
import { readReviewDetail } from "@/requests/review-detail";

export const GET = (_request: Request, context: IdContext) =>
  withRole("reviewer", async () => {
    const request = await readReviewDetail(getDb(), await parseId(context));
    return request ? succeed({ request }) : fail(failure("REQUEST_NOT_FOUND"));
  });
