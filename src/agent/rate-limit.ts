import { and, eq, gte, sql } from "drizzle-orm";
import type { Tx } from "@/db/create-db";
import { supportRequests } from "@/db/schema";

export const REQUEST_LIMITS = {
  /** Above 20, so the simultaneous-refund test fits. */
  perCustomer: 30,
  windowMinutes: 10,
  perDay: 300,
} as const;

/** Any constant works, as long as nothing else uses it. */
const LIMIT_LOCK = 4_071;

const since = (minutes: number) => sql`clock_timestamp() - make_interval(mins => ${minutes})`;

/**
 * Each request costs money, so both limits must hold under concurrency. The
 * lock makes submissions take turns until this transaction ends. Nothing that
 * holds other locks ever waits for this one, so it can't deadlock.
 */
export async function isWithinLimits(tx: Tx, customerId: string): Promise<boolean> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${LIMIT_LOCK})`);
  const recent = await tx.$count(
    supportRequests,
    and(
      eq(supportRequests.customerId, customerId),
      gte(supportRequests.createdAt, since(REQUEST_LIMITS.windowMinutes)),
    ),
  );
  if (recent >= REQUEST_LIMITS.perCustomer) return false;
  const today = await tx.$count(supportRequests, gte(supportRequests.createdAt, since(24 * 60)));
  return today < REQUEST_LIMITS.perDay;
}
