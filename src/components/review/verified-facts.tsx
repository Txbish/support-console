import type { Detail, DetailOrder } from "@/client/serialized";
import { ArrowUUpLeftIcon, CaretRightIcon, CreditCardIcon, DatabaseIcon, PackageIcon, ProhibitIcon, TruckIcon, WarningIcon, type Icon } from "@/components/icons";
import type { RiskFlag } from "@/domain/codes";
import { POLICY } from "@/domain/policy";
import { elapsed, formatDate, money } from "@/presentation/format";
import { ORDER_STATUS } from "@/presentation/labels";
import { CaseSection } from "./case-section";

type HasFlag = (flag: RiskFlag, orderId?: number) => boolean;

interface Step {
  name: string;
  value: string;
  detail?: string;
  icon: Icon;
  isDone: boolean;
  /** Marks a fact behind an escalation, so it stands out from the rest. */
  isFlagged?: boolean;
}

function orderSteps(order: DetailOrder, now: number, hasFlag: HasFlag): Step[] {
  const event = (name: string, icon: Icon, iso: string | null, isFlagged = false): Step => ({
    name,
    icon,
    isFlagged,
    isDone: iso !== null,
    value: iso ? `${elapsed(iso, now)} ago` : "No",
    detail: iso ? formatDate(iso) : undefined,
  });
  // The flag describes the past. Don't keep pointing at it once the parcel has arrived.
  const isStillUndelivered = hasFlag("NOT_DELIVERED", order.id) && order.deliveredAt === null;
  const shipping =
    order.status === "CANCELLED"
      ? [event("Cancelled", ProhibitIcon, order.cancelledAt)]
      : [
          event("Shipped", TruckIcon, order.shippedAt),
          event(
            "Delivered",
            PackageIcon,
            order.deliveredAt,
            isStillUndelivered || hasFlag("OUTSIDE_RETURN_WINDOW", order.id),
          ),
        ];
  const isRefunded = order.refundedPence > 0;
  return [
    { name: "Paid", icon: CreditCardIcon, isDone: true, value: money(order.paidPence), detail: `Placed ${formatDate(order.placedAt)}` },
    ...shipping,
    { name: "Refunded", icon: ArrowUUpLeftIcon, isDone: isRefunded, value: isRefunded ? money(order.refundedPence) : "Nothing yet" },
  ];
}

const dotColour = ({ isDone, isFlagged }: Step) => {
  if (isFlagged) return "bg-mustard text-ink";
  return isDone ? "bg-leaf text-white" : "bg-paper text-muted ring-3 ring-inset ring-pink-deep";
};

function OrderStep({ step, isNextDone }: { step: Step; isNextDone: boolean | null }) {
  const StepIcon = step.isFlagged ? WarningIcon : step.icon;
  return (
    <div className="relative @max-lg:min-h-10 @max-lg:pl-[3.375rem] @lg:pt-13 @lg:pr-3">
      {/* The marker sits inside the term, since a list like this may only hold terms and values. */}
      <dt className="text-sm text-muted">
        {isNextDone !== null && (
          <span aria-hidden className="absolute bg-pink-deep @max-lg:top-10 @max-lg:-bottom-4 @max-lg:left-[1.125rem] @max-lg:w-1 @lg:top-[1.125rem] @lg:right-0 @lg:left-10 @lg:h-1">
            {/* Fills in when the next step happens while the page is open. */}
            <span className={`block size-full origin-top-left bg-leaf transition-transform duration-700 ease-out-expo ${isNextDone ? "" : "@max-lg:scale-y-0 @lg:scale-x-0"}`} />
          </span>
        )}
        <span aria-hidden className={`absolute top-0 left-0 flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-500 ${dotColour(step)}`}>
          <StepIcon weight="bold" className="size-5" />
        </span>
        {step.name}
        {step.isFlagged && <span className="sr-only"> (a reason for escalating)</span>}
      </dt>
      <dd className="text-lg leading-6 font-bold tabular-nums">{step.value}</dd>
      {step.detail && <dd className="text-sm text-muted tabular-nums">{step.detail}</dd>}
    </div>
  );
}

function OrderFacts({ order, now, hasFlag }: { order: DetailOrder; now: number; hasFlag: HasFlag }) {
  const steps = orderSteps(order, now, hasFlag);
  return (
    <div className="@container">
      <div className="flex flex-wrap items-baseline gap-x-3 pb-4">
        <h3 className="font-bold">Order {order.id}</h3>
        <p className="text-muted">
          {order.items.map((item) => `${item.quantity} × ${item.name} at ${money(item.unitPricePence)}`).join(", ")}
        </p>
        <p className="ml-auto text-sm font-bold">{ORDER_STATUS[order.status]}</p>
      </div>
      <dl className="flex flex-col gap-4 @lg:grid @lg:grid-flow-col @lg:auto-cols-fr @lg:gap-0">
        {steps.map((step, index) => (
          <OrderStep key={step.name} step={step} isNextDone={steps[index + 1]?.isDone ?? null} />
        ))}
      </dl>
    </div>
  );
}

function orderState(order: DetailOrder, now: number): string {
  if (order.status === "DELIVERED" && order.deliveredAt) return `Delivered ${elapsed(order.deliveredAt, now)} ago`;
  return ORDER_STATUS[order.status];
}

const OrderRows = ({ orders, now }: { orders: DetailOrder[]; now: number }) => (
  <ul className="divide-y-2 divide-line">
    {orders.map((order) => (
      <li key={order.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5">
        <span className="font-bold tabular-nums">Order {order.id}</span>
        <span className="min-w-0 flex-1 basis-40 break-words">
          {order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
        </span>
        <span className="text-sm text-muted">
          {orderState(order, now)}
          {order.refundedPence > 0 && `, ${money(order.refundedPence)} refunded`}
        </span>
        <span className="font-bold tabular-nums">{money(order.paidPence)}</span>
      </li>
    ))}
  </ul>
);

/** Open when nothing is linked, because then these are the only order facts there are. */
function OtherOrders({ request, now }: { request: Detail; now: number }) {
  const { orders, otherOrders } = request;
  if (orders.length === 0) {
    return (
      <div>
        <h3 className="font-bold">No order was linked. This customer&apos;s recent orders:</h3>
        {otherOrders.length > 0 ? <OrderRows orders={otherOrders} now={now} /> : <p>They have no orders.</p>}
      </div>
    );
  }
  if (otherOrders.length === 0) return null;
  return (
    <details className="group/orders">
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl font-bold hover:text-tomato-deep">
        <CaretRightIcon aria-hidden weight="bold" className="size-4 shrink-0 transition-transform duration-300 ease-spring group-open/orders:rotate-90" />
        Other orders ({otherOrders.length})
      </summary>
      <OrderRows orders={otherOrders} now={now} />
    </details>
  );
}

function CustomerFacts({ customer, isFrequent }: { customer: Detail["customer"]; isFrequent: boolean }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3">
      <div className="min-w-0">
        <dt className="text-sm text-muted">Email</dt>
        <dd className="font-bold break-words">{customer.email}</dd>
      </div>
      <div>
        <dt className="text-sm text-muted">
          Past refunds
          {isFrequent && <span className="sr-only"> (a reason for escalating)</span>}
        </dt>
        <dd className={`font-bold tabular-nums ${isFrequent ? "-ml-2 rounded-full bg-mustard px-2" : ""}`}>
          {customer.recentRefunds} in the last {POLICY.frequentRefundWindowDays} days
        </dd>
      </div>
    </dl>
  );
}

export function VerifiedFacts({ request, now }: { request: Detail; now: number }) {
  const { customer, orders, actions } = request;
  const hasFlag: HasFlag = (flag, orderId) =>
    actions.some((action) => action.riskFlags.includes(flag) && (orderId === undefined || action.orderId === orderId));
  return (
    <CaseSection
      title="Verified facts"
      hint="Read from store records"
      icon={<DatabaseIcon aria-hidden weight="duotone" className="size-6 text-leaf" />}
    >
      <div className="space-y-7 pt-1">
        {orders.map((order) => (
          <OrderFacts key={order.id} order={order} now={now} hasFlag={hasFlag} />
        ))}
        <OtherOrders request={request} now={now} />
        <CustomerFacts customer={customer} isFrequent={hasFlag("FREQUENT_REFUNDS")} />
      </div>
    </CaseSection>
  );
}
