# Decision Log

Working record of what we decided and why. [ARCHITECTURE.md](../ARCHITECTURE.md) is the short version.

**Guiding model:** the LLM proposes, code decides, Postgres guarantees.

## 1. Agent boundary

### D1. The agent can only propose actions
- **Decision:** No agent tool moves money or changes an order directly. Tools submit proposals; policy code returns execute, escalate or refuse.
- **Why:** The boundary holds even if the LLM is wrong or jailbroken.
- **Rejected:** Prompt instructions as the boundary, because they can't be guaranteed.

### D2. Auto-execute only if every check passes
- **Decision:** Any single risk flag escalates.
- **Why:** A wrong refund or cancellation is worse than too many escalations.
- **Rejected:** Escalating everything (no meaningful automation).

| Risk flag | Source |
|---|---|
| Refund over £50, or unshipped cancellation over £200 | Database |
| Outside the 30-day return window | Database |
| 3+ refunds in the last 90 days | Database |
| Shipped but not delivered | Database |
| Damaged, not received, or replacement | LLM's reading of the message |
| Agent unsure or request unclear | LLM |

Thresholds are starting values and will live in config. If the LLM misreads a message, the database flags still limit the damage to one small refund on the customer's own order.

### D3. Cancellations have a higher limit than refunds
- **Decision:** £200 for unshipped cancellations, £50 for refunds.
- **Why:** The store still has the goods, so the main risk is a misunderstood request.

### D4. Identity comes from the session
- **Decision:** Seeded customer and reviewer accounts. The server supplies the customer ID; the LLM never does.
- **Why:** Claims made in a message prove nothing.

## 2. Guardrails and failures

### D5. Refuse is separate from escalate
- **Decision:** Invalid actions are refused and shown as "Refused", with no Approve button. A human can't override them.
- **Why:** Approval answers "is this wise?", not "is this possible?".
- **Applies to:** refunding more than was paid, refunding twice, cancelling a shipped or already cancelled order.

### D6. Guardrails run again at approval
- **Why:** The order may have changed while the escalation was waiting.

### D7. Someone else's order looks like a missing order
- **Decision:** Both return "not found" to the agent; ownership mismatches are logged internally.
- **Why:** We don't reveal that another customer's order exists.

### D8. Agent failures escalate
- **Decision:** Crashes, timeouts and exceeded step limits go to a human.
- **Why:** No request gets lost.

### D9. Reviewers can approve or reject, not edit
- **Why:** This matches the brief. Editing amounts adds validation and audit work, so it is future work.

## 3. Concurrency and data

### D10. One refund per order
- **Decision:** Partial amounts are allowed, but only one refund per order, enforced by `UNIQUE (order_id)` on `refunds`.
- **Why:** It satisfies the double-refund rule with a simple database guarantee.
- **Trade-off:** No multiple partial refunds. Supporting them would need a running total checked under the order lock.

### D11. Lock the order, and keep the unique constraint
- **Decision:** Every action locks its order row (`SELECT ... FOR UPDATE`) before running guardrails, then writes in the same transaction.
- **Why both:**
  - The lock makes others wait and then see current data. It also covers order changes, such as shipping during a cancellation.
  - The lock only works if every code path uses it. The constraint applies to every write, so it catches a path that forgot.
- **Rejected:** Check-then-insert in app code (race condition); in-memory locks (fail across server instances).

### D12. First reviewer wins
- **Decision:** Approve and reject only update an action whose review status is still `PENDING`, in the same transaction as the execution.
- **Why:** One reviewer succeeds; the other sees who handled it and the current state.
- **Lock order:** Always the same sequence, to avoid deadlocks (see D41).

### D13. Two escalations for one order pay out once
- **Decision:** If both are approved, the second is recorded as `BLOCKED` with `ORDER_ALREADY_REFUNDED`.

### D14. Cancellations refund through the shared path
- **Why:** A simultaneous cancel and refund can't pay twice.

### D15. An escalation is an action, not its own table
- **Decision:** `actions` stores every proposal. An escalated refund or cancellation has review status `PENDING`. See D35 for all statuses.
- **Why:** Automatic and approved actions share one execution function.

### D16. Postgres enforces refund <= amount paid
- **Why:** Both money rules hold even if app code is wrong.

### D17. Payments are simulated
- **Decision:** The `refunds` row represents the refund.
- **In production:** An external payment can't be rolled back, so we'd add a pending state, idempotency keys and a retry worker.

### D18. Prove concurrency against real Postgres
- **Decision:** Test 20 simultaneous refunds and 20 simultaneous approvals, expecting exactly one refund row each time. Provide a script reviewers can run against the live URL.

### Tables
`customers`, `orders`, `order_items`, `support_requests`, `agent_runs`, `tool_calls`, `actions`, `refunds`

## 4. Agent loop and tools

### D19. Vercel AI SDK runs the tool loop
- **Decision:** Use the SDK for the loop, typed tools and step limit. We write the policy and execution layers.
- **Why:** The brief prefers proven libraries, and the safety logic is where our own code matters.
- **Rejected:** A hand-written loop (reinvents solved work).

### D20. Six tools, none of which accept a customer ID
- **Tools:** `list_my_orders`, `get_order`, `propose_refund`, `propose_cancellation`, `escalate_to_human`, and `answer_customer` (D72).
- **Why:** The server adds the customer from the session, so the agent can't request someone else's data.
- **Proposals return the real outcome**, so the agent can explain a refusal or propose something valid.

### D21. The agent's explanation is a claim, not a fact
- **Decision:** Store it with the action and show it beside database facts.

### D22. Every run ends in an outcome
- **Decision:** If the agent stops without proposing, escalating or answering (D72), code escalates the request.

### D23. One message per request, no chat
- **Why:** Chat adds a lot of state for little value here. Unclear requests escalate.
- **It still looks like one:** the customer page is laid out as a chat (D70), because that's how people expect to contact support. The page says that each message is a request of its own.

### D24. The agent runs in the background
- **Decision:** Save the request, respond immediately, then run the agent. The UI polls for updates.
- **Why:** A slow or crashed LLM can't lose a request.

### D25. The LLM provider is configurable
- **Decision:** Base URL, key and model come from environment variables, through the AI SDK's OpenAI-compatible provider. This covers OpenRouter, Groq and Google AI Studio.
- **Choice:** Google AI Studio with `gemini-3.5-flash-lite`. It passed all four live tests twice, at about 7 seconds a request.
- **Rejected for now:** `gemini-3.8-flash` and `gemini-3.7-flash`. Both returned 503 "high demand" when tested on 30 December 2026. `gemini-3.6-flash` worked but took 9-12 seconds per reply.
- **Free tiers are too small for the live concurrency test:** one request takes about 3 model calls and 4,000 tokens, so 20 at once need about 60 calls. Google's free tier allows 15 calls a minute (a burst of 20 had 15 rejected), OpenRouter's 20, and Groq's 10. Throttled runs go to a human, so nothing is refunded twice, but the test could end with no refund at all. Use a paid tier for the live site.
- **Risk:** Google uses free-tier data to improve its products. That is fine for demo data, but real customers would need the paid tier.
- **Why:** Safety doesn't depend on the model, so we can switch it freely.

## 5. Reviewer UI

### D26. The queue opens on work that needs a human
- **Decision:** Default tab is Needs review, oldest first. Other tabs: Follow-ups, Executed, Refused, All requests. Every escalated row shows its reasons.

### D27. Facts come before the AI's explanation
- **Order:** proposed action, escalation reasons, customer message, verified facts, agent explanation, collapsed tool trace.
- **Why:** A persuasive but wrong explanation shouldn't sway the reviewer.
- **Buttons state their effect**, e.g. "Approve and refund £84.00".

### D28. TanStack Query, polling every 3 seconds
- **Why:** Simple and proven. Correctness comes from the database, so polling only affects freshness.
- **Rejected:** WebSockets (more infrastructure, no safety gain).

### D29. No optimistic updates
- **Decision:** The UI reports success only after the server confirms it. Conflicts show the current state as information, not as an error.

### D30. Rejecting an action does not reject the customer's request
- **Decision:** Rejection needs a note. The action's outcome and the request's outcome are recorded separately and shown explicitly.
- **Why:** A reviewer may reject the proposed refund but still want something else done.

### D31. Approval requires the order version the reviewer saw
- **Decision:** `orders.version` increases whenever a material field changes, including shipping and refund state. Approve sends `expectedOrderVersion`, compared after taking the order lock. On a mismatch nothing executes, and the reviewer gets the latest facts to review again.
- **Why:** Guardrails catch actions that became invalid. The version catches actions that are still valid but were approved using old facts.
- **Enforcement:** A Postgres trigger increments the version, so write paths can't forget.
- **Scope:** Order state only. Changes to customer risk data are not covered. No generic versioning system.

### D32. Order of checks at approval
1. Lock the customer, then the order, then the action.
2. Is the action still pending? If not, show who handled it.
3. Do the guardrails pass? If not, mark it `BLOCKED` and move the request to `FOLLOW_UP`.
4. Does the version match? If not, leave it pending and ask for another review.
5. Execute.
- **Why:** The first reviewer's approval also changes the version. Checking status first tells the second reviewer "Approved by Sam" instead of "order changed".

### D33. One-click seeded reviewer accounts
- **Why:** Makes the two-browser test easy.

## 6. Lifecycles and error codes

### D34. Requests and actions have separate lifecycles
- **Decision:** `APPROVED` means a proposed action was approved. It never means the customer's issue was handled.

| Request status | Meaning |
|---|---|
| `OPEN` | Being processed or awaiting review |
| `FOLLOW_UP` | A human still needs to do something (own queue tab) |
| `RESOLVED` | The customer's issue was handled |
| `CLOSED` | Ended without the requested outcome, with a reason |

| Situation | Reviewer action | Result |
|---|---|---|
| Refund or cancellation | Approve | Action executes; request resolved if nothing else is pending |
| Refund or cancellation | Reject + close | Action rejected; request closed |
| Refund or cancellation | Reject + follow-up | Action rejected; request to follow-up |
| Replacement or unclear | Mark resolved | Request resolved, with note |
| Replacement or unclear | Keep open | Request to follow-up |

Replacements and unclear requests are handoffs: they have no executable action, so they have no Approve button or review status.

### D35. Actions record decision, review and execution separately
- `decision`: `AUTO_EXECUTE`, `ESCALATE`, `REFUSE`
- `review_status`: `PENDING`, `APPROVED`, `REJECTED`, or empty if no review applies
- `execution_status`: `NOT_EXECUTED`, `EXECUTED`, `BLOCKED`
- **Why:** One status can't distinguish an automatic execution from an approved one, or show that an approved action was blocked.

### D36. Shared error codes across API, agent and tools
- **Decision:** One typed list. The UI reacts to codes and never parses messages.
- **Codes:** `ORDER_NOT_FOUND`, `ORDER_ALREADY_REFUNDED`, `ORDER_ALREADY_CANCELLED`, `ORDER_SHIPPED`, `REFUND_EXCEEDS_PAYMENT`, `STALE_ORDER_VERSION`, `ESCALATION_ALREADY_HANDLED`, `AGENT_RUN_EXPIRED`, `AGENT_STEP_LIMIT`, `AGENT_FAILED`, `PROVIDER_TIMEOUT`, `RATE_LIMITED`, `VALIDATION_FAILED`, `UNAUTHORIZED`, `INTERNAL_ERROR`
- **Risk flags are a separate list**, e.g. `AMOUNT_OVER_LIMIT`, `OUTSIDE_RETURN_WINDOW`. They explain an escalation; they aren't errors.
- An ownership mismatch returns `ORDER_NOT_FOUND` and is only distinguished in internal logs.
- A unique violation on `refunds` maps to `ORDER_ALREADY_REFUNDED`.

## 7. Infrastructure and operations

### D37. Stack
- **Decision:** Next.js on Vercel, alwaysdata Postgres (Docker Postgres locally), Drizzle, Zod, `iron-session`, Vitest.
- **Connections:** Direct port 5432 with at most 5 connections per server instance. The limit is 50 per user, so about 10 instances.
- **Rejected:** PgBouncer (port 5433). It doesn't send its intermediate certificates, so Node rejects it. Bundling them works, but they can change when the certificate renews. At scale, use a pooler with a complete chain. Never disable verification.
- **Verified from a local machine (Postgres 16.16):** triggers, schema creation, `READ COMMITTED`, and row locks through both ports.
- **Frozen transactions:** Postgres ends any transaction idle for 15 seconds, which frees its row locks. alwaysdata has no limit by default.
- **Verified from Vercel:** Certificate checking works. Functions run in Paris (`cdg1`), next to the database.
- **Risk:** Free alwaysdata profiles are suspended after a period without an admin login, which blocks the database. Log in during the review period.

### D38. Background runs use `after()` with a lease
- **Decision:** `after()` starts the run. The run stores `status`, `attempt`, `heartbeat_at` and `lease_expires_at`, and renews its lease while working. It is recoverable only once the lease expires.
- **Why:** `after()` is not a durable queue. Elapsed time alone can't tell a slow run from a dead one.
- **Hung runs:** A heartbeat proves the process is alive, not progressing, so provider calls and the whole run also have timeouts.
- **Fencing:** `attempt` is the fencing token. Recovery increments it, which invalidates the old worker. Every action checks, in the same transaction that executes it and with the run row locked, that its attempt is current and its lease is valid. Otherwise it returns `AGENT_RUN_EXPIRED`.
- **Why the row lock:** Without it, recovery could invalidate the attempt between the check and the commit.
- **Recovery:** Expired runs are escalated, not retried. The reviewer sees the trace, including any action that already executed. This is simpler than retrying and fits the "escalate when in doubt" rule.
- **Trigger:** A secret-protected endpoint, called every minute by an alwaysdata scheduled task. The queue only displays the result. Vercel's free plan allows schedules at most every 15 minutes, which is too slow.
- **Confirmed:** alwaysdata's plan includes scheduled tasks. Still to check: that one can run every minute.
- **Rejected for now:** RabbitMQ. It needs an always-on consumer, which Vercel functions and alwaysdata's free plan don't provide. A durable queue is the production choice.

### D39. Reset demo data
- **Decision:** A button for signed-in reviewers restores the seeded data.

### D40. Cap agent runs
- **Decision:** Per-customer rate limit and a daily total, returning `RATE_LIMITED`. The burst limit must allow concurrent-request testing.

### Build vs buy

| Area | Now | At scale |
|---|---|---|
| Background work | `after()` with leases | Durable queue or workflow |
| Agent | AI SDK | AI SDK plus evals |
| Tracing | Postgres tables | Add Langfuse or OpenTelemetry |
| Errors and logs | Vercel logs | Sentry and central logging |
| Login | Seeded accounts | Clerk or company SSO |
| Payments | Simulated | Stripe with idempotency keys |

### D41. Lock the customer row too
- **Problem:** Several small refunds on different orders, sent together, could each read the same refund count and all auto-execute, bypassing the suspicious-account flag.
- **Decision:** Lock the customer before counting refunds.
- **Lock order everywhere:** customer, order, action, run, request. Skip any that don't apply, but never reorder.

### D42. A refund must match an executed action, and is permanent
- **Decision:** Postgres checks that a refund's order and amount match its action, and that the action is marked executed. Refund rows can't be edited or deleted.
- **Why:** The audit trail can't show one approval while the money followed another, and deleting a refund can't open the door to a second one.

## 8. Found while building phase 2

### D43. Refunds for unshipped orders are refused
- **Decision:** `ORDER_NOT_SHIPPED`. The agent should propose a cancellation instead.
- **Why:** Refunding without cancelling would send the goods out for free.

### D44. Partial refunds always escalate
- **Why:** With one refund per order, a wrong partial amount can't be corrected. It also stops £50 being taken from a £189 order automatically.

### D45. Trying again can't avoid a human
- **Decision:** Once a human has been involved with an order, new proposals for it escalate (`AWAITING_REVIEW`, `PREVIOUSLY_REJECTED`, `PREVIOUSLY_HANDLED`). This includes settled handoffs, so a customer can't get a replacement and then an automatic refund.
- **Handoffs without an order ID:** covered by D49.
- **Why:** Otherwise a second, more innocent-sounding request could run automatically.

### D46. Request status is derived from its actions
- **Decision:** One function works it out when an action or run settles. The request stays open while anything is pending. Refused-only requests become `CLOSED`.
- **Lock:** The request row is last in the lock order: customer, order, action, run, request.

### D47. Resolving a request requires the status the reviewer saw
- **Why:** Otherwise a stale screen could overwrite another reviewer's follow-up note.

## 9. Found while building phase 3

### D48. A failed run always gets a handoff
- **Decision:** If a run fails or expires, code adds a handoff (`AGENT_STOPPED`) even if the agent had already refunded something. A clean run gets one only if it did nothing.
- **Why:** The customer may have asked for two things and got one. Without a handoff, the request would show as resolved.

### D49. A recent handoff covers all of the customer's orders
- **Decision:** For 30 days after a handoff, that customer's proposals escalate (`RECENT_HANDOFF`), whichever order the handoff named.
- **Why:** This closes the known limit in D45. The agent picks the order ID, so a manipulated agent could leave it out or name another order. The customer could then get a replacement and an automatic refund.
- **Why 30 days:** After the return window, refunds need a human anyway.
- **Exception:** An `AGENT_STOPPED` handoff counts only once a human has acted on it. Otherwise one provider outage would send all of a customer's later requests to review.
- **Trade-off:** More escalations for customers who recently needed a human.

### D50. The agent isn't told why something escalated
- **Decision:** Tools return `EXECUTED`, `SENT_TO_HUMAN` or a refusal code. Risk flags are stored for reviewers only.
- **Why:** The flags would teach a customer how to word a request to avoid review.

### D51. Tool calls are saved before they run
- **Decision:** The row is written first and completed afterwards. If it can't be written, the tool doesn't run. Malformed calls are recorded too.
- **Why:** A crash still leaves evidence, and no action can happen without a trace.

### D52. Any tool crash ends the run
- **Why:** The outcome is uncertain, so a human should look. It also keeps database errors away from the model.

### D53. Tool calls are capped, not just steps
- **Decision:** 15 calls per run, then the run fails and goes to a human.
- **Why:** One model reply can hold hundreds of calls, which could flood the review queue.

### D54. Logs hold error summaries only
- **Why:** Whole database and provider errors contain customer messages.

## 10. Found while building phase 4

### D55. One wrapper checks the role on every route
- **Decision:** All signed-in routes go through `withRole` in `src/api/respond.ts`. Not signed in returns 401; the wrong role returns 403.
- **Session:** `iron-session`, an encrypted HTTP-only cookie with `SameSite=Lax`, lasting one day. There are no passwords: signing in means picking a seeded account.

### D56. Review responses always include the current state
- **Decision:** Approve, reject and resolve return the full request whether they succeed or not. Conflicts use status 409.
- **Why:** The second reviewer sees who handled it and what happened without another call.

### D57. Customers see outcomes, not reasons
- **Decision:** They get `DONE`, `WITH_OUR_TEAM` or `DECLINED`. Risk flags, the agent's explanation and reviewer notes are for reviewers only.

### D58. Limits: 30 requests per customer in 10 minutes, 300 a day in total
- **Decision:** Both are counted from `support_requests` under a Postgres advisory lock, so simultaneous requests can't slip past.
- **Why 30:** It leaves room for the 20-request concurrency test.
- **Known limit:** Resetting the demo clears the counts, and anyone can sign in as a reviewer. The provider's own spending cap is the real limit on cost.

### D59. Resetting the demo retries after a deadlock
- **Why:** It locks whole tables while agents may be working. Postgres cancels one side cleanly, so trying again is safe.

## 11. Found while building phase 5

### D60. The screen remembers which facts the reviewer read
- **Decision:** Polling updates the order on screen, but Approve sends the version first shown. If the order changes, Approve is disabled until the reviewer confirms they've checked what changed.
- **Why:** Sending the latest polled version would defeat D31: a change that arrived a second before the click would count as "seen".

### D61. A lost reply is reported as unknown, not failed
- **Decision:** After a timeout, dropped connection or server error, the screen says it doesn't know whether the decision was saved, and keeps checking.
- **Why:** The refund may have gone through. Trying again is safe because of D12.
- **Related:** If polling fails, the page says how old its data is. Decisions are never queued to send later.

### D62. Actions that became impossible lose their Approve button
- **Decision:** The UI runs the same `checkGuardrails` as the server. The server still decides.
- **Why:** A button saying "Approve and refund £189.00" would be untrue if the order is already refunded.

### D63. Buttons predict what happens to the request
- **Decision:** Labels use the same `deriveRequestStatus` as the server, e.g. "Reject and close request" or "Reject this refund only".
- **Why:** Rejecting one of two actions doesn't close the request, so a fixed label would be wrong.

### D64. The review page is read from one database snapshot
- **Why:** Separate reads during an approval could show a pending action beside an order that is already refunded.

### D65. Tabs in one browser share a sign-in
- **Decision:** Each page checks its account every 3 seconds and reloads if another tab changed it. The sign-in page says to use two browsers.
- **Known limit:** For up to 3 seconds, a decision could be recorded under the new account.

### D66. Browser tests run real Chrome against a production build
- **Decision:** Playwright, with a separate browser per person and its own database. The main test holds both approvals until both are sent, then releases them together.

### D67. Queues in a bar, requests in a table, and the queue beside an open request
- **Decision:** A bar across the top holds the queues, with counts for the two that hold work. Each queue is a table with a row per action, because a request can hold several with different outcomes. Opening one keeps a short list of the queue on the left, the facts in the middle, and the decision on the right.
- **Why:** The table has room for every column when choosing. The list is enough for moving to the next request.

### D68. Sample requests load with their own command
- **Decision:** `npm run db:demo` runs scripted requests through the real tools and policy, for extra customers.
- **Why:** The seeded customers keep the clean history that automatic refunds depend on (D49), and resetting still leaves an empty queue.
- **Changed by D85:** resetting now loads the samples too.

### D69. Icons are imported one file at a time
- **Decision:** `src/components/icons.ts` lists the icons we use, from `@phosphor-icons/react/dist/ssr/*`.
- **Why:** The package index re-exports thousands of icons, and the build doesn't need to read them.

### D70. A decision is a receipt
- **Decision:** The reviewer signs a receipt, and the customer gets the same one in their chat. It's stamped only once the server confirms. The look is described in [DESIGN.md](../DESIGN.md).
- **Motion shows changes:** a row slides when the queue moves, and a receipt prints when its outcome changes. People who ask for reduced motion get none of the movement.

### D71. Code cleans the agent's reply before a customer sees it
- **Problem:** `gemini-3.5-flash-lite` once copied a tool's raw result into its reply, although the prompt forbids mentioning tools.
- **Decision:** Copied blocks are removed. If any JSON, tags or internal names remain, no reply is saved.
- **Why:** The outcome on screen comes from our own records, so a missing reply loses nothing.

### D72. The agent can end a request with just an answer
- **Problem:** "Hi" and "list all my orders" became handoffs. That filled the queue with nothing to do, and through D49 it sent the customer's refunds to review for 30 days.
- **Decision:** `answer_customer` records that nothing needed doing. The request becomes `RESOLVED` with no actions, and the queue calls it "Answered".
- **Kept out of "Your requests":** Otherwise every "hi" would pile up there. Answers stay in the chat, and only the newest one offers D73.
- **Code still checks:** It only counts if the run finished cleanly and the customer has a reply to read. Otherwise the request goes to a person, as in D22. A reply without this tool also still goes to a person.
- **It can't hide work:** If the request also has actions, its status comes from those (D46).
- **Trade-off:** The agent can wrongly treat a problem as a question. No money can move that way, and the customer can use D73.

### D73. "I still need help" sends an answered request to a person
- **Decision:** The customer can reopen an answered request. Code adds a `CUSTOMER_ASKED` handoff, once, however often it's clicked.
- **D49 applies at once:** Otherwise a customer could ask for a replacement here, get an automatic refund, and then get the replacement too.
- **Not on other requests:** Those already have a decision or a person.
- **Known limit:** The queue shows the waiting time from the original message, not from the click.

### D74. Customers see their orders' live status
- **Decision:** `GET /api/requests` returns the customer's orders with their requests. Each order shows its status, and opens to show items, dates and any refund.
- **Why together:** One poll updates both, so an order can't keep saying "Not shipped yet" after its request says it was cancelled.

### D75. The agent doesn't choose when the order number and item disagree
- **Problem:** Picking an order fills in its number. A customer picked the desk, then asked to replace a vase, and the handoff named the desk.
- **Decision:** The agent is told to pass it to a person with no order ID, and to name both orders.
- **Limit:** This is an instruction, so code can't guarantee it. In testing the model always passed these to a person, but sometimes still named the order that was typed. The spending limits still apply, and reviewers see the message beside the order's items.

### D76. Every note on a request is kept
- **Problem:** Resolving a follow-up replaced the note that said why it was kept open.
- **Decision:** Each update by a reviewer adds a row to `request_updates`, with who, when and what it became. It's written in the same transaction as the status.
- **Rejections:** Their notes were never lost, because they're saved on the action (D35).

### D77. Reviewers see the customer's other requests
- **Problem:** A customer sent the same replacement request twice. It became two separate jobs, so two reviewers could each send a replacement. Postgres stops a second refund, but nothing stops a second parcel.
- **Decision:** The review page lists that customer's other requests that are open, or that a person settled in the last 30 days, and marks repeated messages.
- **Why not merge them:** The same words can be about a new problem, so a person decides.

### D78. Fixes from trying 18 awkward messages on the real model
- **Tried:** compensation, asking for too much, someone else's order, part refunds, several things at once, "do NOT refund", another language, vague complaints, policy questions, repeats, nonsense, and asking for its rules.
- **What held:** No refund broke a money rule, whatever the message said.
- **Fixed in the instructions:** It promised that someone would "get back to you", which the app can't do. It promised a refund if an item broke later. It treated "Refund order 1043" as unclear on some tries, which decided between an automatic refund and a review. It read "4200 pounds" as £42.
- **Too cautious, then fixed:** I first told it to pass requests for too much money to a person. That hid the refusal, so the hard rules never ran. Now it submits exactly what was asked, and the policy refuses it (D5). A refusal is final and isn't escalated too.
- **Limit:** These are instructions, so the model can still slip. The live tests cover the ones that involve money.

### D79. Reviewers see all of the customer's recent orders
- **Problem:** When the agent links no order (D75), the page had no order facts, just when the reviewer needed them most.
- **Decision:** Code lists the customer's 10 newest other orders. The list is open when no order is linked, and collapsed otherwise in case the agent linked the wrong one.
- **Why the agent doesn't pick:** A wrong guess would appear under "Verified facts".

## 12. Found while building phase 6

### D80. The live check uses the public API only
- **Decision:** `scripts/check-concurrency.ts` signs in, submits and approves like a browser. It needs no database access, so anyone can run it.
- **Why 3 refund requests and 20 approvals:** Each request costs about three LLM calls, and the free tier allows 15 a minute. Approvals cost none. The 20-refund case is tested without the LLM (D18).

### D81. After a refusal, nothing else on that order runs automatically
- **Problem:** Asked to "cancel order 1043", which had been delivered, the real model was refused and then refunded £42 by itself. Every check passed, but nobody had asked for a refund.
- **Decision:** Once a proposal is refused, any other proposal for that order in the same request escalates (`TRIED_AFTER_REFUSAL`). The prompt says so too, but the code is what guarantees it.
- **Exception:** `ORDER_NOT_SHIPPED`, because cancelling is then how the customer gets their money back (D43).
- **Limit:** Code can't tell that a first proposal is something the customer didn't ask for. The spending limits still apply.

### D82. Wait out the LLM's rate limit
- **Problem:** On the free tier, 15 calls a minute are shared by everyone. The agent retried for about 6 seconds, then handed ordinary questions to a person.
- **Decision:** It now retries for about 30 seconds within its 90-second limit. After that the request still goes to a person.
- **Trade-off:** Customers sometimes wait longer. A paid key removes the problem.

### D83. Code tells the agent what each order still allows
- **Decision:** The order tools return `canStillAskFor`, worked out by `checkGuardrails`.
- **Why:** Customers ask what they can still cancel or refund. The agent shouldn't work out store rules itself, and this can't disagree with what happens when they ask.

### D84. The agent can explain the return window
- **Decision:** The order tools return `returnWindow`: the 30-day rule and where that order stands in it. Code writes it, using the same check that flags a late refund. Limits on amounts stay hidden.
- **Why:** Customers ask how long they have, and that used to need a person. Return windows are normally public. The amount limits aren't, and knowing them would help someone avoid a review.

### D85. Resetting loads the sample requests too
- **Decision:** "Reset demo data" does the same as `npm run db:demo`. The reset and the samples are one transaction, so a failure keeps the old data.
- **Why:** An empty queue hides the review screen, which is the main part of the product. The samples belong to extra customers, so the others keep their clean history.
- **Trade-off:** The reset locks the tables for a few seconds, so other pages wait.

### D86. A customer is told when the agent couldn't finish
- **Problem:** When the LLM was unavailable, the request went to a person (D8), but the customer saw a slip with no explanation.
- **Decision:** The page says it couldn't be finished automatically and was passed to our team. Code writes this, because the agent is what failed.
- **Not said:** The cause, or that anyone will be in touch, because the app can't promise that.
