import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const orderStatus = pgEnum("order_status", [
  "PLACED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
]);
export const requestStatus = pgEnum("request_status", [
  "OPEN",
  "FOLLOW_UP",
  "RESOLVED",
  "CLOSED",
]);
export const runStatus = pgEnum("run_status", [
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "EXPIRED",
]);
export const actionType = pgEnum("action_type", [
  "REFUND",
  "CANCELLATION",
  "HANDOFF",
]);
export const actionDecision = pgEnum("action_decision", [
  "AUTO_EXECUTE",
  "ESCALATE",
  "REFUSE",
]);
export const reviewStatus = pgEnum("review_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
]);
export const executionStatus = pgEnum("execution_status", [
  "NOT_EXECUTED",
  "EXECUTED",
  "BLOCKED",
]);

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => timestamptz("created_at").notNull().defaultNow();

export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  createdAt: createdAt(),
});

export const reviewers = pgTable("reviewers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  createdAt: createdAt(),
});

/**
 * `version` and `refundedPence` are maintained by database triggers
 * (see drizzle/0001_order_triggers.sql). Application code never sets them.
 */
export const orders = pgTable(
  "orders",
  {
    id: integer("id").primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    status: orderStatus("status").notNull().default("PLACED"),
    paidPence: integer("paid_pence").notNull(),
    refundedPence: integer("refunded_pence").notNull().default(0),
    version: integer("version").notNull().default(1),
    placedAt: timestamptz("placed_at").notNull().defaultNow(),
    shippedAt: timestamptz("shipped_at"),
    deliveredAt: timestamptz("delivered_at"),
    cancelledAt: timestamptz("cancelled_at"),
  },
  (t) => [
    index("orders_customer_id_idx").on(t.customerId),
    // Target for the refunds foreign key that copies the amount paid.
    unique("orders_id_paid_pence_key").on(t.id, t.paidPence),
    check("orders_paid_positive", sql`${t.paidPence} > 0`),
    check(
      "orders_refund_within_payment",
      sql`${t.refundedPence} BETWEEN 0 AND ${t.paidPence}`,
    ),
    check(
      "orders_status_matches_dates",
      sql`CASE ${t.status}
        WHEN 'PLACED' THEN ${t.shippedAt} IS NULL AND ${t.deliveredAt} IS NULL AND ${t.cancelledAt} IS NULL
        WHEN 'SHIPPED' THEN ${t.shippedAt} IS NOT NULL AND ${t.deliveredAt} IS NULL AND ${t.cancelledAt} IS NULL
        WHEN 'DELIVERED' THEN ${t.shippedAt} IS NOT NULL AND ${t.deliveredAt} IS NOT NULL AND ${t.cancelledAt} IS NULL
        WHEN 'CANCELLED' THEN ${t.shippedAt} IS NULL AND ${t.deliveredAt} IS NULL AND ${t.cancelledAt} IS NOT NULL
      END`,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    name: text("name").notNull(),
    quantity: integer("quantity").notNull(),
    unitPricePence: integer("unit_price_pence").notNull(),
  },
  (t) => [
    index("order_items_order_id_idx").on(t.orderId),
    check("order_items_quantity_positive", sql`${t.quantity} > 0`),
    check("order_items_price_not_negative", sql`${t.unitPricePence} >= 0`),
  ],
);

/** What the customer asked for. Its status tracks their issue, not any one action. */
export const supportRequests = pgTable(
  "support_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    message: text("message").notNull(),
    status: requestStatus("status").notNull().default("OPEN"),
    outcomeNote: text("outcome_note"),
    handledBy: uuid("handled_by").references(() => reviewers.id),
    createdAt: createdAt(),
    finishedAt: timestamptz("finished_at"),
  },
  (t) => [
    index("support_requests_status_created_at_idx").on(t.status, t.createdAt),
    index("support_requests_customer_id_idx").on(t.customerId, t.createdAt),
    check(
      "support_requests_finished_when_done",
      sql`(${t.status} IN ('RESOLVED', 'CLOSED')) = (${t.finishedAt} IS NOT NULL)`,
    ),
  ],
);

/** What reviewers wrote while settling a request. Rows are only ever added. */
export const requestUpdates = pgTable(
  "request_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => supportRequests.id),
    reviewerId: uuid("reviewer_id")
      .notNull()
      .references(() => reviewers.id),
    /** What the request became. */
    status: requestStatus("status").notNull(),
    note: text("note").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("request_updates_request_id_idx").on(t.requestId, t.createdAt)],
);

/** `attempt` is the fencing token: recovery increments it to invalidate a late worker. */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => supportRequests.id),
    status: runStatus("status").notNull().default("PROCESSING"),
    attempt: integer("attempt").notNull().default(1),
    heartbeatAt: timestamptz("heartbeat_at").notNull().defaultNow(),
    leaseExpiresAt: timestamptz("lease_expires_at").notNull(),
    model: text("model").notNull(),
    finalResponse: text("final_response"),
    errorCode: text("error_code"),
    /** Set when the agent says it only had to answer. The answer is `finalResponse`. */
    answeredAt: timestamptz("answered_at"),
    startedAt: timestamptz("started_at").notNull().defaultNow(),
    finishedAt: timestamptz("finished_at"),
  },
  (t) => [
    uniqueIndex("agent_runs_one_active_per_request")
      .on(t.requestId)
      .where(sql`${t.status} = 'PROCESSING'`),
    index("agent_runs_request_id_idx").on(t.requestId),
    index("agent_runs_expired_leases_idx")
      .on(t.leaseExpiresAt)
      .where(sql`${t.status} = 'PROCESSING'`),
    check(
      "agent_runs_finished_when_done",
      sql`(${t.status} <> 'PROCESSING') = (${t.finishedAt} IS NOT NULL)`,
    ),
  ],
);

export const toolCalls = pgTable(
  "tool_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id),
    sequence: integer("sequence").notNull(),
    toolName: text("tool_name").notNull(),
    input: jsonb("input").notNull(),
    output: jsonb("output"),
    errorCode: text("error_code"),
    durationMs: integer("duration_ms"),
    createdAt: createdAt(),
  },
  (t) => [unique("tool_calls_run_id_sequence_key").on(t.runId, t.sequence)],
);

/**
 * Every proposal, whatever the outcome. An escalation is a REFUND or
 * CANCELLATION with review status PENDING. A HANDOFF has nothing to execute,
 * so it is settled through its request instead of a review.
 */
export const actions = pgTable(
  "actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => supportRequests.id),
    runId: uuid("run_id").references(() => agentRuns.id),
    orderId: integer("order_id").references(() => orders.id),
    type: actionType("type").notNull(),
    amountPence: integer("amount_pence"),
    category: text("category").notNull(),
    explanation: text("explanation").notNull(),
    decision: actionDecision("decision").notNull(),
    riskFlags: text("risk_flags").array().notNull().default(sql`'{}'::text[]`),
    /** Why the action was refused or blocked. */
    errorCode: text("error_code"),
    reviewStatus: reviewStatus("review_status"),
    executionStatus: executionStatus("execution_status")
      .notNull()
      .default("NOT_EXECUTED"),
    reviewedBy: uuid("reviewed_by").references(() => reviewers.id),
    reviewedAt: timestamptz("reviewed_at"),
    reviewNote: text("review_note"),
    executedAt: timestamptz("executed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    // Target for the refunds foreign key that ties money to its approval.
    unique("actions_id_order_id_amount_key").on(t.id, t.orderId, t.amountPence),
    index("actions_request_id_idx").on(t.requestId),
    index("actions_order_id_idx").on(t.orderId),
    index("actions_pending_review_idx")
      .on(t.createdAt)
      .where(sql`${t.reviewStatus} = 'PENDING'`),
    check(
      "actions_amount_positive",
      sql`${t.amountPence} IS NULL OR ${t.amountPence} > 0`,
    ),
    // COALESCE matters: a CHECK passes on NULL, which would let bad rows in.
    check(
      "actions_valid_lifecycle",
      sql`COALESCE(CASE
        WHEN ${t.decision} = 'AUTO_EXECUTE' THEN
          ${t.type} <> 'HANDOFF' AND ${t.reviewStatus} IS NULL AND ${t.executionStatus} = 'EXECUTED'
        WHEN ${t.decision} = 'REFUSE' THEN
          ${t.type} <> 'HANDOFF' AND ${t.reviewStatus} IS NULL AND ${t.executionStatus} = 'NOT_EXECUTED' AND ${t.errorCode} IS NOT NULL
        WHEN ${t.type} = 'HANDOFF' THEN
          ${t.reviewStatus} IS NULL AND ${t.executionStatus} = 'NOT_EXECUTED'
        WHEN ${t.reviewStatus} = 'APPROVED' THEN
          ${t.executionStatus} = 'EXECUTED' OR (${t.executionStatus} = 'BLOCKED' AND ${t.errorCode} IS NOT NULL)
        ELSE
          ${t.reviewStatus} IS NOT NULL AND ${t.executionStatus} = 'NOT_EXECUTED'
      END, false)`,
    ),
    check(
      "actions_review_is_attributed",
      sql`COALESCE(${t.reviewStatus} IN ('APPROVED', 'REJECTED'), false)
        = (${t.reviewedBy} IS NOT NULL AND ${t.reviewedAt} IS NOT NULL)`,
    ),
    check(
      "actions_rejection_has_note",
      sql`${t.reviewStatus} IS DISTINCT FROM 'REJECTED' OR COALESCE(length(trim(${t.reviewNote})) > 0, false)`,
    ),
    check(
      "actions_executed_is_complete",
      sql`(${t.executionStatus} = 'EXECUTED') = (${t.executedAt} IS NOT NULL)
        AND (${t.executionStatus} <> 'EXECUTED' OR (${t.orderId} IS NOT NULL AND ${t.amountPence} IS NOT NULL))`,
    ),
  ],
);

/**
 * Money returned to customers. The money rules are enforced here:
 *  - one refund per order: UNIQUE (order_id)
 *  - never more than was paid: `orderPaidPence` must equal the order's
 *    `paid_pence` (composite foreign key), and the amount can't exceed it.
 *  - only what was decided: order and amount must match the action (composite
 *    foreign key), which must be marked executed (trigger).
 *  - permanent: a trigger rejects updates and deletes.
 */
export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: integer("order_id").notNull(),
    orderPaidPence: integer("order_paid_pence").notNull(),
    actionId: uuid("action_id").notNull(),
    amountPence: integer("amount_pence").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("refunds_one_per_order").on(t.orderId),
    unique("refunds_one_per_action").on(t.actionId),
    foreignKey({
      name: "refunds_order_paid_fk",
      columns: [t.orderId, t.orderPaidPence],
      foreignColumns: [orders.id, orders.paidPence],
    }),
    foreignKey({
      name: "refunds_match_action_fk",
      columns: [t.actionId, t.orderId, t.amountPence],
      foreignColumns: [actions.id, actions.orderId, actions.amountPence],
    }),
    check(
      "refunds_amount_within_payment",
      sql`${t.amountPence} > 0 AND ${t.amountPence} <= ${t.orderPaidPence}`,
    ),
  ],
);
