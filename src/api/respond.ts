import { z } from "zod";
import { readAccount } from "@/auth/session";
import type { Account, Role } from "@/auth/accounts";
import { failure, type ErrorCode, type Failure } from "@/domain/codes";
import { describeError } from "@/domain/describe-error";

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  ORDER_NOT_FOUND: 404,
  ESCALATION_NOT_FOUND: 404,
  REQUEST_NOT_FOUND: 404,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};
/** The rest mean the request was fine, but the current state doesn't allow it. */
const CONFLICT = 409;

export const fail = (result: Failure, extra: object = {}, status = STATUS[result.code] ?? CONFLICT) =>
  Response.json({ ...result, ...extra }, { status });

export const succeed = (body: object, status = 200) => Response.json({ ok: true, ...body }, { status });

/** Turns thrown errors into codes, so no error text reaches the client. */
export async function handleErrors(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof z.ZodError) return fail(failure("VALIDATION_FAILED"));
    console.error("Request failed.", describeError(error));
    return fail(failure("INTERNAL_ERROR"));
  }
}

/** Every signed-in route goes through here, so none can forget the role check. */
export function withRole(role: Role, handler: (account: Account) => Promise<Response>): Promise<Response> {
  return handleErrors(async () => {
    const account = await readAccount();
    if (!account) return fail(failure("UNAUTHORIZED"));
    if (account.role !== role) return fail(failure("UNAUTHORIZED"), {}, 403);
    return handler(account);
  });
}

export async function parseBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const body: unknown = await request.json().catch(() => undefined);
  return schema.parse(body);
}

const idParams = z.object({ id: z.uuid() });
export type IdContext = { params: Promise<{ id: string }> };
export const parseId = async (context: IdContext) => idParams.parse(await context.params).id;
