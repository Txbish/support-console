import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

/** Real environment variables win over .env.local. */
export function loadLocalEnv(): void {
  if (existsSync(".env.local")) loadEnvFile(".env.local");
}
