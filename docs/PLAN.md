# Build Plan

Ordered by risk: the pass/fail requirements come first. Each phase ends with a check. Reasons are in [DECISIONS.md](DECISIONS.md).

## Status
- **Phase 1:** done locally on `feat/foundation`. Database checks passed on alwaysdata (see D37).
- **Phase 2:** done on `feat/safe-execution`, which builds on phase 1.
- **Phase 3:** done on `feat/agent`, which builds on phase 2. `npm run test:live` passes with the real model.
- **Phase 4:** done on `feat/api`, which builds on phase 3.
- **Phase 5:** done on `feat/ui`. `npm run test:e2e` covers the two-browser test.
- **Phase 6:** deployed, and the concurrency check passes on the live site. Still to do: schedule the recovery call.

## 1. Foundation
- Scaffold Next.js, Drizzle, Zod, Vitest and Docker Postgres
- Schema, constraints, `orders.version` trigger and seed data
- Test alwaysdata: SSL, PgBouncer transactions, trigger creation, scheduled task
- **Done when:** migrations and seed run locally and on alwaysdata

## 2. Safe execution (no LLM)
- Shared error codes and risk flags
- Policy function: execute, escalate or refuse
- One execution function: locks, guardrails, fencing check, writes
- Approve and reject
- **Done when these pass on real Postgres:**
  - 20 simultaneous refunds on one order create one refund
  - 20 simultaneous approvals execute once
  - Two escalations for one order pay once
  - Simultaneous cancel and refund pay once
  - Simultaneous refunds across orders can't bypass the refund-count flag
  - A stale order version is rejected
  - A worker with an expired attempt can't act
  - Raw SQL can't insert a second refund or one above the amount paid

## 3. Agent
- Five tools, step limit, timeouts and tool-call trace
- Background run, lease renewal and recovery endpoint
- Tests with a mocked model, then a real one
- Entry points already built: `proposeAction` and `recordHandoff` in `src/actions/propose.ts`
- Finishing or expiring a run must call `settleRequest`, or its request stays `OPEN`
- If a run ends with no action, record a handoff before marking it finished
- **Done when:** the three example requests in the brief work, and prompt injection can't cross the boundary

## 4. API and sessions
- Seeded customer and reviewer sign-in
- Requests, queue, detail, approve, reject, resolve and reset
- Rate limit and daily cap
- Entry points already built: `submitRequest` in `src/agent/submit-request.ts` and `getAgentModel` in `src/agent/model.ts`
- The route that calls `submitRequest` needs a `maxDuration` above 90 seconds, or runs get cut off
- **Done when:** customers can't reach reviewer endpoints or other customers' data

## 5. UI
- Customer request form with status
- Reviewer queue, review page and conflict states
- Response types already exported: `Queue`, `ReviewDetail` and `CustomerRequest` in `src/requests/`
- `listAccounts` in `src/auth/accounts.ts` supplies the sign-in page
- **Done when:** the two-browser approval test behaves correctly

## 6. Ship
- Deploy early in this phase, then set the scheduled task
- Concurrency script against the live URL
- `README.md` and `ARCHITECTURE.md` (1-3 pages)
- **Done when:** a fresh clone runs from the README, and all live checks pass

## If time runs short, cut in this order
1. Daily cap (keep the rate limit and the provider's spending cap)
2. Collapsible trace UI (show plain JSON)
3. Extra queue tabs (use one filter)

Never cut phase 2 or its tests.
