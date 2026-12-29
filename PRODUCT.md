# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Reviewers (primary).** Support staff who work through the queue for hours at a time. They need to see what happened, whether an action is safe, and what approving it will do. When needs conflict, the design favours them over people seeing the product for the first time.
- **Customers.** They send one message and check how it ended.

## Product Purpose

An AI agent handles refunds, cancellations and other support requests for an online store. It carries out the safe ones and passes the rest to a person. A wrong refund or cancellation is worse than too many escalations, so success means reviewers decide quickly without making unsafe decisions.

## Positioning

The agent proposes, code decides, and Postgres guarantees. No prompt can make the agent skip a human check or refund an order twice.

## Operating Context

- Reviewers work on office screens, often with two people on the same queue at once.
- Several reviewers can open the same request. The first decision wins, and the others see who made it.
- Requests arrive while the queue is open, so screens refresh every 3 seconds.

## Capabilities and Constraints

- Queues: Needs review (default, oldest first), Follow-ups, Executed, Refused, All requests.
- Review page order is fixed: proposed action, escalation reason, customer message, facts from store records, AI explanation, tool calls. Facts come before the explanation so that a persuasive one can't lead.
- Buttons name their effect, such as "Approve and refund £84.00".
- Nothing is shown as done until the server confirms it. A lost reply is reported as unknown.
- Reviewers approve or reject. They can't edit amounts.
- Light theme only.
- Terms: an *action* is what the agent proposed; a *request* is what the customer asked for. They have separate outcomes.

See [docs/DECISIONS.md](docs/DECISIONS.md) for the reasons.

## Brand Commitments

- Every decision is a till receipt: the slip a reviewer signs is the one the customer gets. See [DESIGN.md](DESIGN.md).
- Strong colour, crafted components and purposeful motion. It must never look like a generic grey admin tool.
- The customer page is a chat, in the style of ChatGPT and Claude.
- Phosphor icons, and loaders from `generative-loaders`.

## Evidence on Hand

- Seeded customers, orders and past refunds in `src/db/seed-data.ts`.
- Sample requests for every queue in `src/demo/scenarios.ts`, loaded with `npm run db:demo` or "Reset demo data". All of it is fictional.

## Product Principles

1. Safety before speed, and speed before looks.
2. Show facts before opinions, and label which is which.
3. Say exactly what a button will do, and only what has really happened.
4. Status colours keep one meaning each. The brand colours never stand in for a status.
