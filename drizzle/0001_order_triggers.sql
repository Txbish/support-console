-- orders.version increases exactly when a material field changes. Doing this
-- here means no write path can forget it, or set the version itself.
CREATE FUNCTION set_order_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.customer_id, NEW.status, NEW.paid_pence, NEW.refunded_pence,
      NEW.shipped_at, NEW.delivered_at, NEW.cancelled_at)
     IS DISTINCT FROM
     (OLD.customer_id, OLD.status, OLD.paid_pence, OLD.refunded_pence,
      OLD.shipped_at, OLD.delivered_at, OLD.cancelled_at)
  THEN
    NEW.version := OLD.version + 1;
  ELSE
    NEW.version := OLD.version;
  END IF;

  IF NEW.refunded_pence IS DISTINCT FROM OLD.refunded_pence
     AND NEW.refunded_pence IS DISTINCT FROM
         COALESCE((SELECT amount_pence FROM refunds WHERE order_id = NEW.id), 0)
  THEN
    RAISE EXCEPTION 'order % refunded amount must match its refund', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'orders_refunded_matches_refund';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER orders_set_version
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_order_version();
--> statement-breakpoint
-- Keeps orders.refunded_pence in step with refunds, which also bumps the version.
CREATE FUNCTION record_refund_on_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE orders SET refunded_pence = NEW.amount_pence WHERE id = NEW.order_id;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER refunds_record_on_order
  AFTER INSERT ON refunds
  FOR EACH ROW EXECUTE FUNCTION record_refund_on_order();
--> statement-breakpoint
-- Money only moves for an action already marked executed in this transaction.
CREATE FUNCTION require_executed_action() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM actions WHERE id = NEW.action_id AND execution_status = 'EXECUTED'
  ) THEN
    RAISE EXCEPTION 'action % is not executed', NEW.action_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'refunds_action_executed';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER refunds_require_executed_action
  BEFORE INSERT ON refunds
  FOR EACH ROW EXECUTE FUNCTION require_executed_action();
--> statement-breakpoint
-- TRUNCATE doesn't fire row triggers, so the demo reset still works.
CREATE FUNCTION reject_refund_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'refunds are permanent'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'refunds_permanent';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER refunds_permanent
  BEFORE UPDATE OR DELETE ON refunds
  FOR EACH ROW EXECUTE FUNCTION reject_refund_change();
