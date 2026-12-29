import { z } from "zod";

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ });

type DatabaseVariable =
  | "DATABASE_URL"
  | "DATABASE_URL_DIRECT"
  | "TEST_DATABASE_URL";

export function readDatabaseUrl(name: DatabaseVariable): string {
  const result = postgresUrl.safeParse(process.env[name]);
  if (!result.success) {
    // Never include the value: it contains a password.
    throw new Error(`${name} must be set to a PostgreSQL URL. See .env.example.`);
  }
  return result.data;
}
