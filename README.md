# Support Operations Console

An AI agent proposes refunds and cancellations for an e-commerce store. Code decides whether each one runs, needs a human, or is refused, and Postgres guarantees no order is refunded twice.

Work in progress. See the [decision log](docs/DECISIONS.md) and [build plan](docs/PLAN.md).

## Run locally

Requires Node.js 22+ and Docker.

```bash
npm install
cp .env.example .env.local
npm run db:up       # start Postgres on port 5544
npm run db:migrate
npm run db:seed     # deletes all data, then loads the demo data
npm run dev
```

Set `SESSION_SECRET` and `RECOVERY_SECRET` in `.env.local`, using `openssl rand -hex 32` for each.

The agent needs an LLM. Set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` in `.env.local` for any OpenAI-compatible provider.

Open http://localhost:3000 and pick an account. To act as two reviewers at once, use two browsers or a private window, because tabs share a sign-in.

## API

| Route | Who | Purpose |
|---|---|---|
| `GET`, `POST`, `DELETE /api/session` | Anyone | Show the account, sign in, sign out |
| `GET`, `POST /api/requests` | Customer | List or submit requests |
| `GET /api/requests/:id` | Customer | One request |
| `GET /api/review/requests?tab=` | Reviewer | Queue |
| `GET /api/review/requests/:id` | Reviewer | Everything needed to decide |
| `POST /api/review/actions/:id/approve` | Reviewer | Approve and execute |
| `POST /api/review/actions/:id/reject` | Reviewer | Reject with a note |
| `POST /api/review/requests/:id/resolve` | Reviewer | Settle a handoff or follow-up |
| `POST /api/review/reset` | Reviewer | Restore the demo data |

## Recovering stuck runs

If a server dies while the agent is working, this hands the request to a human. Call it every minute:

```bash
curl -fsS -X POST -H "Authorization: Bearer $RECOVERY_SECRET" https://<host>/api/internal/recover-runs
```

## Checks

```bash
npm test            # needs npm run db:up; uses a separate test database
npm run build && npm run test:e2e   # two reviewers in real browsers; needs Chrome and npm run db:up
npm run test:live   # tries the real LLM on the example requests
npm run typecheck
npm run lint
```
