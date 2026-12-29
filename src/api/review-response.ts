import { eq } from "drizzle-orm";
import type { ReviewResult } from "@/actions/review";
import type { Db } from "@/db/create-db";
import { actions } from "@/db/schema";
import { describeError } from "@/domain/describe-error";
import { readReviewDetail } from "@/requests/review-detail";
import { fail, succeed } from "./respond";

type RequestLookup = { requestId: string } | { actionId: string };

async function readCurrentState(db: Db, lookup: RequestLookup) {
  const requestId =
    "requestId" in lookup ? lookup.requestId : await requestIdForAction(db, lookup.actionId);
  return (requestId && (await readReviewDetail(db, requestId))) || null;
}

/**
 * Always sends the current state, win or lose, so a reviewer who came second
 * sees who handled it and what happened.
 *
 * The decision is already saved by now. If reading it back fails, still report
 * what happened: an error would suggest the refund didn't go through.
 */
export async function reviewResponse(db: Db, result: ReviewResult, lookup: RequestLookup) {
  const request = await readCurrentState(db, lookup).catch((error: unknown) => {
    console.error("Could not read a request after its review.", describeError(error));
    return null;
  });
  return result.ok ? succeed({ request }) : fail(result, { request });
}

async function requestIdForAction(db: Db, actionId: string): Promise<string | undefined> {
  const [action] = await db
    .select({ requestId: actions.requestId })
    .from(actions)
    .where(eq(actions.id, actionId));
  return action?.requestId;
}
