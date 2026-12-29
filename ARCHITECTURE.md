# Architecture

**The LLM proposes, code decides, Postgres guarantees.**

The store would rather escalate too often than make one wrong refund. So the agent never holds the power to move money: it can only submit a proposal. Every decision here is explained in more detail in [docs/DECISIONS.md](docs/DECISIONS.md).

```mermaid
flowchart LR
  C[Customer message] --> A[Agent loop]
  A -->|proposal| P{Policy code}
  P -->|every check passes| X[executeAction]
  P -->|any risk flag| Q[Review queue]
  P -->|breaks a hard rule| R[Refused]
  Q -->|human approves| G{Hard rules again}
  G -->|still valid| X
  G -->|order changed| B[Blocked]
  X --> D[(Postgres constraints)]
```

## 1. Agent boundary

| Result | When |
|---|---|
| **Runs automatically** | Refunds up to £50, delivered in the last 30 days. Cancellations up to £200, not shipped. Only if no risk flag is set. |
| **Needs a person** | Over those limits, partial refunds, not delivered yet, 3 or more refunds in 90 days, a recent handoff or rejection, another attempt after a refusal, claims of damage, a missing parcel or a wrong item, or an agent that is unsure. Replacements always. |
| **Refused, even for a person** | More than was paid, already refunded, already cancelled, already shipped (cancellation), or not this customer's order. |

**Where it is enforced:**
- `checkGuardrails` in [src/domain/policy.ts](src/domain/policy.ts) holds the hard rules. It runs on every proposal, and again when a person approves, because the order may have changed since.
- `decide` in the same file returns execute, escalate or refuse. One risk flag is enough to escalate.
- `executeAction` in [src/actions/execute.ts](src/actions/execute.ts) is the only code that moves money. Automatic and approved actions both end there.

The prompt contains guidance, but nothing depends on it. If the model were fully jailbroken, the worst it could do alone is what this policy already allows: a small, valid action on that customer's own order.

**What the boundary can't do:** code can't check whether a parcel really arrived broken. Those flags come from the model's reading of the message. If it misreads one, the database checks still limit the damage.

## 2. Tool design

| Tool | Purpose |
|---|---|
| `list_my_orders`, `get_order` | Read this customer's orders |
| `propose_refund`, `propose_cancellation` | Submit a proposal, and get back what really happened |
| `escalate_to_human` | Hand over anything else |
| `answer_customer` | Record that a greeting or question needed no action |

- **No tool accepts a customer ID.** The server takes it from the session, so the agent has no way to ask for someone else's data.
- **Narrow tools, not SQL or a general API.** Each input has a strict schema, and there is no tool that pays.
- **Tools return the outcome:** `EXECUTED`, `SENT_TO_HUMAN` or a refusal code. The agent can then tell the customer the truth. It isn't told which risk flag was raised, because that would teach people how to word a request.
- **The model chooses the tools and their order.** The AI SDK runs the loop. We cap it at 8 steps, 15 tool calls and 90 seconds.
- **Everything is stored.** `support_requests`, `agent_runs`, `tool_calls` and `actions` hold the message, each call with its input and result, the decision, and who approved it. Calls are saved before they run, so a crash leaves a trace.

## 3. Failure handling

| Failure | What happens |
|---|---|
| Made-up order ID | `ORDER_NOT_FOUND`. Nothing runs. |
| Someone else's order | The same answer, so we don't reveal that it exists. The mismatch is logged internally. |
| Refund above the payment | Refused by policy. Postgres would also reject the row. |
| Two refunds at once | The second waits for the order lock, then sees the refund and is refused. |
| Two reviewers approve at once | One succeeds. The other gets a 409 with the current state and sees who decided. |
| Order changes during review | Approval sends the order version the reviewer saw. A different version stops it and shows what changed. |
| Model crashes, times out or does nothing | The request goes to a person. It is never silently dropped. |
| Server dies mid-run | The run's lease expires and a scheduled call hands it to a person. A late worker can't act, because its attempt number is no longer valid. |
| Reply lost after an approval | The screen says the result is unknown, then shows the real state. Retrying is safe. |

**The database has the last word on money.** `refunds` has `UNIQUE (order_id)`. A refund can't exceed the payment, must match an executed action exactly, and can't be edited or deleted. These hold even if application code is wrong.

`npm run check:concurrency -- <url>` tests this on a running deployment, through its public API.

## 4. Build vs buy

| Area | Built here | At scale |
|---|---|---|
| Agent loop | Vercel AI SDK | The same, plus an evaluation set run on every prompt change |
| Policy and execution | Our own code | Still our own: this is the product's safety logic |
| Background work | Next.js `after()`, leases and a recovery endpoint | A durable queue or workflow engine. `after()` can lose work, and we only recover by escalating. |
| Payments | A `refunds` row | Stripe, with idempotency keys, a pending state and retries, because an outside payment can't be rolled back |
| Tracing | Postgres tables | Keep them as the audit record, and add Langfuse or OpenTelemetry |
| Logs and errors | Vercel logs | Sentry and central logging, with alerts on escalation rate |
| Sign-in | Seeded demo accounts, no passwords | Clerk or company SSO, with reviewer permissions |
| Database | alwaysdata free plan, 5 direct connections per server | Managed Postgres with a pooler, backups and a replica |
| Live updates | Polling every 3 seconds | Server-sent events, if the number of reviewers makes polling costly |

## 5. Significant decisions

### A row lock and a unique constraint, not one of them
Each action locks the order (`SELECT ... FOR UPDATE`), checks the rules, and writes in the same transaction. The lock gives the second request current data and a clear answer, and it also covers changes such as shipping during a cancellation. But a lock only protects code that remembers to take it, so the constraint covers every other write.
- **Rejected: check, then insert.** Two requests can both pass the check.
- **Rejected: a lock in memory or Redis.** Memory isn't shared between servers, and Redis adds a second system that can disagree with the database.
- **Cost:** one refund per order. A partial refund uses it up, so partial refunds always go to a person.

### Approval sends the version the reviewer saw
A reviewer can approve only the facts that were on their screen. A database trigger increases `orders.version` whenever something important changes.
- **Rejected: last write wins.** Someone could approve a £189 refund based on facts that are no longer true.
- **Rejected: locking a request to the reviewer who opened it.** People leave tabs open, so it needs timeouts and takeovers, and it still doesn't protect against the order changing.

### Escalate failed runs instead of retrying them
If a run dies, a person gets it, along with the record of what it already did.
- **Rejected: automatic retry.** The run may have already acted, and a second attempt might choose differently. The database would stop a double refund, but not a different wrong action.
- **Cost:** a provider outage fills the review queue. That is the failure the store asked for.

## 6. Known limits
- Anyone can sign in as a reviewer, and reset the data. This is a demo.
- The model is on a free tier with 15 calls a minute. Beyond that, requests go to a person instead of failing.
- Replacements, and messages to customers, happen outside this app. Follow-ups only record them.
