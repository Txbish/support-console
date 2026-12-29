import { fail, handleErrors, parseBody, succeed } from "@/api/respond";
import { findAccount, signInSchema } from "@/auth/accounts";
import { readAccount, signIn, signOut } from "@/auth/session";
import { getDb } from "@/db";
import { failure } from "@/domain/codes";

export const GET = () => handleErrors(async () => succeed({ account: (await readAccount()) ?? null }));

export const POST = (request: Request) =>
  handleErrors(async () => {
    const account = await findAccount(getDb(), await parseBody(request, signInSchema));
    if (!account) return fail(failure("UNAUTHORIZED"));
    await signIn(account);
    return succeed({ account });
  });

export const DELETE = () =>
  handleErrors(async () => {
    await signOut();
    return succeed({});
  });
