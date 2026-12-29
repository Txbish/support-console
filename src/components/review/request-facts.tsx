import type { ReactNode } from "react";
import type { Detail, DetailAction, DetailOrder } from "@/client/serialized";
import { AGENT_STOPPED_CATEGORY } from "@/domain/proposal";
import { POLICY } from "@/domain/policy";
import { reviewedLine } from "@/presentation/decision";
import { elapsed, formatDate, money } from "@/presentation/format";
import {
  actionStatus,
  actionTitle,
  codeText,
  escalationReasons,
  ORDER_STATUS,
  type ReasonSource,
} from "@/presentation/labels";
import { Badge, Section } from "../ui";

const isFromSystem = (action: DetailAction) => action.category === AGENT_STOPPED_CATEGORY;

const SOURCE_TEXT: Record<ReasonSource, string> = {
  records: "from store records",
  agent: "the agent's reading of the message",
};

function ActionSummary({ action, viewer }: { action: DetailAction; viewer: string }) {
  const reasons = escalationReasons(action);
  const reviewed = reviewedLine(action, viewer);
  return (
    <li>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-lg font-semibold">{actionTitle(action)}</span>
        <Badge label={actionStatus(action)} />
      </p>
      {action.errorCode && (
        <p className="mt-1">
          {codeText(action.errorCode)}.
          {action.decision === "REFUSE" && " This is a hard rule, so a reviewer can't override it."}
        </p>
      )}
      {isFromSystem(action) && <p className="mt-1 max-w-[75ch]">{action.explanation}</p>}
      {reasons.length > 0 && (
        <div className="mt-3">
          <h3 className="text-sm font-semibold">Why it was escalated</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {reasons.map((reason) => (
              <li key={reason.text}>
                {reason.text} <span className="text-sm text-muted">({SOURCE_TEXT[reason.source]})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {reviewed && <p className="mt-3 text-sm">{reviewed}</p>}
      {action.reviewNote && <p className="mt-1 text-sm whitespace-pre-wrap">Note: {action.reviewNote}</p>}
    </li>
  );
}

export function Proposal({ request, viewer }: { request: Detail; viewer: string }) {
  return (
    <Section title={request.actions.length > 1 ? "Proposed actions" : "Proposed action"}>
      {request.actions.length === 0 && (
        <p>{request.run?.status === "PROCESSING" ? "The agent is still working on this." : "None."}</p>
      )}
      <ul className="space-y-6">
        {request.actions.map((action) => (
          <ActionSummary key={action.id} action={action} viewer={viewer} />
        ))}
      </ul>
    </Section>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="grid grid-cols-[8rem_1fr] gap-4 border-t border-line py-1.5 first:border-t-0">
    <dt className="text-muted">{name}</dt>
    <dd className="min-w-0 break-words tabular-nums">{children}</dd>
  </div>
);

function OrderFacts({ order, now }: { order: DetailOrder; now: number }) {
  const when = (iso: string | null) => (iso ? `${formatDate(iso)}, ${elapsed(iso, now)} ago` : "No");
  return (
    <div>
      <h3 className="font-semibold">Order {order.id}</h3>
      <dl className="mt-1">
        <Fact name="Status">{ORDER_STATUS[order.status]}</Fact>
        <Fact name="Paid">{money(order.paidPence)}</Fact>
        <Fact name="Refunded">{order.refundedPence > 0 ? money(order.refundedPence) : "Nothing yet"}</Fact>
        <Fact name="Items">
          {order.items.map((item) => (
            <p key={item.name}>
              {item.quantity} × {item.name}, {money(item.unitPricePence)} each
            </p>
          ))}
        </Fact>
        <Fact name="Placed">{when(order.placedAt)}</Fact>
        {order.status === "CANCELLED" ? (
          <Fact name="Cancelled">{when(order.cancelledAt)}</Fact>
        ) : (
          <>
            <Fact name="Shipped">{when(order.shippedAt)}</Fact>
            <Fact name="Delivered">{when(order.deliveredAt)}</Fact>
          </>
        )}
      </dl>
    </div>
  );
}

export function VerifiedFacts({ request, now }: { request: Detail; now: number }) {
  const { customer, orders } = request;
  return (
    <Section title="Facts from store records">
      <div className="space-y-5">
        {orders.length === 0 && <p>The agent didn&apos;t link this request to one of the customer&apos;s orders.</p>}
        {orders.map((order) => (
          <OrderFacts key={order.id} order={order} now={now} />
        ))}
        <div>
          <h3 className="font-semibold">Customer</h3>
          <dl className="mt-1">
            <Fact name="Name">{customer.name}</Fact>
            <Fact name="Email">{customer.email}</Fact>
            <Fact name="Recent refunds">
              {customer.recentRefunds} in the last {POLICY.frequentRefundWindowDays} days
            </Fact>
          </dl>
        </div>
      </div>
    </Section>
  );
}

export function AgentExplanation({ request }: { request: Detail }) {
  const actions = request.actions.filter((action) => !isFromSystem(action));
  if (actions.length === 0) return null;
  return (
    <Section title="The agent's explanation">
      <p className="mb-3 text-sm text-muted">Written by AI and not verified. Check it against the facts above.</p>
      <div className="space-y-3">
        {actions.map((action) => (
          <div key={action.id}>
            {actions.length > 1 && <h3 className="font-semibold">{actionTitle(action)}</h3>}
            <p className="max-w-[75ch] break-words whitespace-pre-wrap">{action.explanation}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}
