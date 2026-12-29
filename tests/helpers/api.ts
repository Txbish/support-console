import type { Account, SignIn } from "@/auth/accounts";
import { CUSTOMERS, REVIEWERS } from "@/db/seed-data";
import { POST as signInRoute } from "@/app/api/session/route";

/** One browser's cookies. Mock next/headers so `cookies()` returns `browser.current`. */
export class CookieJar {
  private readonly values = new Map<string, string>();
  get(name: string) {
    const value = this.values.get(name);
    return value === undefined ? undefined : { name, value };
  }
  set(name: string, value: string, options?: { maxAge?: number }) {
    if (options?.maxAge === 0) this.values.delete(name);
    else this.values.set(name, value);
  }
}
export const browser = { current: new CookieJar() };

export const customer = (key: keyof typeof CUSTOMERS): SignIn => ({ role: "customer", id: CUSTOMERS[key].id });
export const reviewer = (key: keyof typeof REVIEWERS): SignIn => ({ role: "reviewer", id: REVIEWERS[key].id });

export const post = (body?: unknown, url = "http://test") =>
  new Request(url, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

/** Opens a fresh browser and signs in. Assign the result to `browser.current` to switch back to it. */
export async function signInAs(account: SignIn): Promise<CookieJar> {
  browser.current = new CookieJar();
  const response = await signInRoute(post(account));
  const body: { ok: boolean; account?: Account } = await response.json();
  if (!body.ok) throw new Error("Sign-in failed");
  return browser.current;
}

export const withId = (id: string) => ({ params: Promise.resolve({ id }) });
