import { createHash, timingSafeEqual } from "node:crypto";
import { recoverExpiredRuns } from "@/agent/run-lifecycle";
import { getDb } from "@/db";
import { failure } from "@/domain/codes";

const MIN_SECRET_LENGTH = 32;

/** Hashing first gives equal lengths, which timingSafeEqual requires. */
const isSame = (a: string, b: string) => {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
};

function isAuthorized(request: Request): boolean {
  const secret = process.env.RECOVERY_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH) {
    console.error(`RECOVERY_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
    return false;
  }
  return isSame(request.headers.get("authorization") ?? "", `Bearer ${secret}`);
}

/** Called every minute by a scheduled task. */
export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) return Response.json(failure("UNAUTHORIZED"), { status: 401 });

  const result = await recoverExpiredRuns(getDb());
  // A failing status makes the scheduler report it.
  return Response.json({ ok: result.failed === 0, ...result }, { status: result.failed ? 500 : 200 });
}
