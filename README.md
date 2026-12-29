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

## Checks

```bash
npm test            # needs npm run db:up; uses a separate test database
npm run typecheck
npm run lint
```
