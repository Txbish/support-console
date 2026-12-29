import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";
import { failure, type Failure } from "@/domain/codes";

const UNIQUE_VIOLATION = "23505";

const isDuplicateRefund = (error: unknown) =>
  error instanceof DrizzleQueryError &&
  error.cause instanceof DatabaseError &&
  error.cause.code === UNIQUE_VIOLATION &&
  error.cause.constraint === "refunds_one_per_order";

/**
 * Locks normally catch a duplicate first. If a code path ever skips them, the
 * unique constraint rolls the transaction back and this reports it cleanly.
 */
export async function guardDuplicateRefund<T>(
  transaction: () => Promise<T>,
): Promise<T | Failure> {
  try {
    return await transaction();
  } catch (error) {
    if (!isDuplicateRefund(error)) throw error;
    console.error("Duplicate refund stopped by the database, not by a lock.");
    return failure("ORDER_ALREADY_REFUNDED");
  }
}
