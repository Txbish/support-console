import { redirect } from "next/navigation";
import type { Account, Role } from "./accounts";
import { readAccount } from "./session";

/** For pages. The API checks the role again, so this only decides what to show. */
export async function requireRole(role: Role): Promise<Account> {
  const account = await readAccount();
  if (account?.role !== role) redirect("/");
  return account;
}
