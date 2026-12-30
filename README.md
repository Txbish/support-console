# Support Operations Console

An AI agent proposes refunds and cancellations for an e-commerce store. Code decides whether each one runs, needs a human, or is refused, and Postgres guarantees no order is refunded twice.

**Live:** https://support-console-pi.vercel.app. Pick any account, no password needed.

- [ARCHITECTURE.md](ARCHITECTURE.md): how it works and why
- [docs/DECISIONS.md](docs/DECISIONS.md): every decision, in order

## Run locally

Requires Node.js 22+ and Docker.

```bash
npm install
cp .env.example .env.local
npm run db:up       # start Postgres on port 5544
npm run db:migrate
npm run db:demo     # deletes all data, then loads the demo data and sample requests
npm run dev
```

The samples fill every queue and don't need an LLM. "Reset demo data" in the app does the same as `npm run db:demo`. To start with an empty Needs review queue instead, run `npm run db:seed`.

Set `SESSION_SECRET` and `RECOVERY_SECRET` in `.env.local`, using `openssl rand -hex 32` for each.

The agent needs an LLM. Set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` in `.env.local` for any OpenAI-compatible provider.

Open http://localhost:3000 and pick an account. To act as two reviewers at once, use two browsers or a private window, because tabs share a sign-in.

## API

| Route | Who | Purpose |
|---|---|---|
| `GET`, `POST`, `DELETE /api/session` | Anyone | Show the account, sign in, sign out |
| `GET`, `POST /api/requests` | Customer | List requests and orders, or submit a request |
| `GET /api/requests/:id` | Customer | One request |
| `POST /api/requests/:id/help` | Customer | Pass an answered request to a person |
| `GET /api/review/requests?tab=` | Reviewer | Queue |
| `GET /api/review/requests/:id` | Reviewer | Everything needed to decide |
| `POST /api/review/actions/:id/approve` | Reviewer | Approve and execute |
| `POST /api/review/actions/:id/reject` | Reviewer | Reject with a note |
| `POST /api/review/requests/:id/resolve` | Reviewer | Settle a handoff or follow-up |
| `POST /api/review/reset` | Reviewer | Restore the demo data and sample requests |

## Recovering stuck runs

If a server dies while the agent is working, this hands the request to a human. Call it every minute:

```bash
curl -fsS -X POST -H "Authorization: Bearer $RECOVERY_SECRET" https://<host>/api/internal/recover-runs
```

## Prove the concurrency rules

This fires 3 refund requests at once, then 20 approvals at once from two reviewers, and expects one refund each time. It works on the live site or locally, and **resets the demo data first**.

```bash
npm run check:concurrency -- https://support-console-pi.vercel.app
```

To check by hand, look for more than one row per order: `SELECT order_id, count(*) FROM refunds GROUP BY order_id;`

## Deploy

1. Create a Postgres database. Set `DATABASE_URL` and `DATABASE_URL_DIRECT`, with `?sslmode=verify-full`.
2. Run `npm run db:migrate`, then `npm run db:demo`. Run migrations before every deployment that adds one.
3. On Vercel, set `DATABASE_URL`, `SESSION_SECRET`, `RECOVERY_SECRET`, `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`. Set `regions` in `vercel.json` to one near the database.
4. Run `vercel deploy --prod`.
5. Schedule the recovery call above to run every minute.

## Checks

```bash
npm test            # needs npm run db:up; uses a separate test database
npm run build && npm run test:e2e   # two reviewers in real browsers; needs Chrome and npm run db:up
npm run test:live   # tries the real LLM on the example requests
npm run typecheck
npm run lint
```

## Known limits

I ran out of free LLM calls on Gemini, Groq and OpenRouter, so I couldn't test and refine the agent's edge cases any further. When the LLM is unavailable, new requests go to a person instead.
