import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import type { Account } from "./accounts";

const MIN_SECRET_LENGTH = 32;
const ONE_DAY_SECONDS = 24 * 60 * 60;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters. See .env.example.`);
  }
  return secret;
}

/** An encrypted, HTTP-only cookie. SameSite=Lax stops other sites posting with it. */
const openSession = async () =>
  getIronSession<{ account?: Account }>(await cookies(), {
    password: sessionSecret(),
    cookieName: "support_session",
    ttl: ONE_DAY_SECONDS,
    cookieOptions: { secure: process.env.NODE_ENV === "production", sameSite: "lax" },
  });

export const readAccount = async (): Promise<Account | undefined> => (await openSession()).account;

export async function signIn(account: Account): Promise<void> {
  const session = await openSession();
  session.account = account;
  await session.save();
}

export async function signOut(): Promise<void> {
  (await openSession()).destroy();
}
