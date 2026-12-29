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

The agent needs an LLM. Set `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL` in `.env.local` for any OpenAI-compatible provider.

## Recovering stuck runs

If a server dies while the agent is working, this hands the request to a human. Call it every minute:

```bash
curl -fsS -X POST -H "Authorization: Bearer $RECOVERY_SECRET" https://<host>/api/internal/recover-runs
```

## Checks

```bash
npm test            # needs npm run db:up; uses a separate test database
npm run test:live   # tries the real LLM on the example requests
npm run typecheck
npm run lint
```
