CREATE TYPE "public"."action_decision" AS ENUM('AUTO_EXECUTE', 'ESCALATE', 'REFUSE');--> statement-breakpoint
CREATE TYPE "public"."action_type" AS ENUM('REFUND', 'CANCELLATION', 'HANDOFF');--> statement-breakpoint
CREATE TYPE "public"."execution_status" AS ENUM('NOT_EXECUTED', 'EXECUTED', 'BLOCKED');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('PLACED', 'SHIPPED', 'DELIVERED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('OPEN', 'FOLLOW_UP', 'RESOLVED', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."review_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('PROCESSING', 'COMPLETED', 'FAILED', 'EXPIRED');--> statement-breakpoint
CREATE TABLE "actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"run_id" uuid,
	"order_id" integer,
	"type" "action_type" NOT NULL,
	"amount_pence" integer,
	"category" text NOT NULL,
	"explanation" text NOT NULL,
	"decision" "action_decision" NOT NULL,
	"risk_flags" text[] DEFAULT '{}'::text[] NOT NULL,
	"error_code" text,
	"review_status" "review_status",
	"execution_status" "execution_status" DEFAULT 'NOT_EXECUTED' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"executed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "actions_id_order_id_amount_key" UNIQUE("id","order_id","amount_pence"),
	CONSTRAINT "actions_amount_positive" CHECK ("actions"."amount_pence" IS NULL OR "actions"."amount_pence" > 0),
	CONSTRAINT "actions_valid_lifecycle" CHECK (COALESCE(CASE
        WHEN "actions"."decision" = 'AUTO_EXECUTE' THEN
          "actions"."type" <> 'HANDOFF' AND "actions"."review_status" IS NULL AND "actions"."execution_status" = 'EXECUTED'
        WHEN "actions"."decision" = 'REFUSE' THEN
          "actions"."type" <> 'HANDOFF' AND "actions"."review_status" IS NULL AND "actions"."execution_status" = 'NOT_EXECUTED' AND "actions"."error_code" IS NOT NULL
        WHEN "actions"."type" = 'HANDOFF' THEN
          "actions"."review_status" IS NULL AND "actions"."execution_status" = 'NOT_EXECUTED'
        WHEN "actions"."review_status" = 'APPROVED' THEN
          "actions"."execution_status" = 'EXECUTED' OR ("actions"."execution_status" = 'BLOCKED' AND "actions"."error_code" IS NOT NULL)
        ELSE
          "actions"."review_status" IS NOT NULL AND "actions"."execution_status" = 'NOT_EXECUTED'
      END, false)),
	CONSTRAINT "actions_review_is_attributed" CHECK (COALESCE("actions"."review_status" IN ('APPROVED', 'REJECTED'), false)
        = ("actions"."reviewed_by" IS NOT NULL AND "actions"."reviewed_at" IS NOT NULL)),
	CONSTRAINT "actions_rejection_has_note" CHECK ("actions"."review_status" IS DISTINCT FROM 'REJECTED' OR COALESCE(length(trim("actions"."review_note")) > 0, false)),
	CONSTRAINT "actions_executed_is_complete" CHECK (("actions"."execution_status" = 'EXECUTED') = ("actions"."executed_at" IS NOT NULL)
        AND ("actions"."execution_status" <> 'EXECUTED' OR ("actions"."order_id" IS NOT NULL AND "actions"."amount_pence" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"status" "run_status" DEFAULT 'PROCESSING' NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_expires_at" timestamp with time zone NOT NULL,
	"model" text NOT NULL,
	"final_response" text,
	"error_code" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "agent_runs_finished_when_done" CHECK (("agent_runs"."status" <> 'PROCESSING') = ("agent_runs"."finished_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" integer NOT NULL,
	"name" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_pence" integer NOT NULL,
	CONSTRAINT "order_items_quantity_positive" CHECK ("order_items"."quantity" > 0),
	CONSTRAINT "order_items_price_not_negative" CHECK ("order_items"."unit_price_pence" >= 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" integer PRIMARY KEY NOT NULL,
	"customer_id" uuid NOT NULL,
	"status" "order_status" DEFAULT 'PLACED' NOT NULL,
	"paid_pence" integer NOT NULL,
	"refunded_pence" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"placed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"shipped_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "orders_id_paid_pence_key" UNIQUE("id","paid_pence"),
	CONSTRAINT "orders_paid_positive" CHECK ("orders"."paid_pence" > 0),
	CONSTRAINT "orders_refund_within_payment" CHECK ("orders"."refunded_pence" BETWEEN 0 AND "orders"."paid_pence"),
	CONSTRAINT "orders_status_matches_dates" CHECK (CASE "orders"."status"
        WHEN 'PLACED' THEN "orders"."shipped_at" IS NULL AND "orders"."delivered_at" IS NULL AND "orders"."cancelled_at" IS NULL
        WHEN 'SHIPPED' THEN "orders"."shipped_at" IS NOT NULL AND "orders"."delivered_at" IS NULL AND "orders"."cancelled_at" IS NULL
        WHEN 'DELIVERED' THEN "orders"."shipped_at" IS NOT NULL AND "orders"."delivered_at" IS NOT NULL AND "orders"."cancelled_at" IS NULL
        WHEN 'CANCELLED' THEN "orders"."shipped_at" IS NULL AND "orders"."delivered_at" IS NULL AND "orders"."cancelled_at" IS NOT NULL
      END)
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" integer NOT NULL,
	"order_paid_pence" integer NOT NULL,
	"action_id" uuid NOT NULL,
	"amount_pence" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_one_per_order" UNIQUE("order_id"),
	CONSTRAINT "refunds_one_per_action" UNIQUE("action_id"),
	CONSTRAINT "refunds_amount_within_payment" CHECK ("refunds"."amount_pence" > 0 AND "refunds"."amount_pence" <= "refunds"."order_paid_pence")
);
--> statement-breakpoint
CREATE TABLE "reviewers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviewers_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "support_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"message" text NOT NULL,
	"status" "request_status" DEFAULT 'OPEN' NOT NULL,
	"outcome_note" text,
	"handled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "support_requests_finished_when_done" CHECK (("support_requests"."status" IN ('RESOLVED', 'CLOSED')) = ("support_requests"."finished_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "tool_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"tool_name" text NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb,
	"error_code" text,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tool_calls_run_id_sequence_key" UNIQUE("run_id","sequence")
);
--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_request_id_support_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."support_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_reviewed_by_reviewers_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."reviewers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_request_id_support_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."support_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_paid_fk" FOREIGN KEY ("order_id","order_paid_pence") REFERENCES "public"."orders"("id","paid_pence") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_match_action_fk" FOREIGN KEY ("action_id","order_id","amount_pence") REFERENCES "public"."actions"("id","order_id","amount_pence") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_handled_by_reviewers_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."reviewers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actions_request_id_idx" ON "actions" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "actions_order_id_idx" ON "actions" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "actions_pending_review_idx" ON "actions" USING btree ("created_at") WHERE "actions"."review_status" = 'PENDING';--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_one_active_per_request" ON "agent_runs" USING btree ("request_id") WHERE "agent_runs"."status" = 'PROCESSING';--> statement-breakpoint
CREATE INDEX "agent_runs_request_id_idx" ON "agent_runs" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "agent_runs_expired_leases_idx" ON "agent_runs" USING btree ("lease_expires_at") WHERE "agent_runs"."status" = 'PROCESSING';--> statement-breakpoint
CREATE INDEX "order_items_order_id_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "orders_customer_id_idx" ON "orders" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "support_requests_status_created_at_idx" ON "support_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "support_requests_customer_id_idx" ON "support_requests" USING btree ("customer_id","created_at");