import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/create-db";
import { customers, reviewers } from "@/db/schema";

export const signInSchema = z.object({
  role: z.enum(["customer", "reviewer"]),
  id: z.uuid(),
});
export type SignIn = z.infer<typeof signInSchema>;
export type Role = SignIn["role"];
export interface Account extends SignIn {
  name: string;
}

const tableFor = (role: Role) => (role === "customer" ? customers : reviewers);

/** The demo has no passwords: signing in means picking a seeded account. */
export async function findAccount(db: Db, { role, id }: SignIn): Promise<Account | undefined> {
  const table = tableFor(role);
  const [found] = await db.select({ name: table.name }).from(table).where(eq(table.id, id));
  return found && { role, id, name: found.name };
}

export async function listAccounts(db: Db, role: Role): Promise<Account[]> {
  const table = tableFor(role);
  const rows = await db.select({ id: table.id, name: table.name }).from(table).orderBy(asc(table.name));
  return rows.map((row) => ({ role, ...row }));
}
