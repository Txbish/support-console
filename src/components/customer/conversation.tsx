"use client";

import { InlineLoader, TextLoader } from "generative-loaders";
import { useEffect, useRef, useState } from "react";
import type { CustomerRequestData } from "@/client/serialized";
import { ReceiptIcon } from "@/components/icons";
import { missingReplyText, type OrderSummary } from "@/presentation/customer";
import { formatDateTime } from "@/presentation/format";
import { isAnswered } from "@/presentation/labels";
import { OutcomeSlip } from "./outcome-slip";
import { StillNeedHelp } from "./still-need-help";

export const turnId = (requestId: string) => `request-${requestId}`;

const Bubble = ({ text, isSending = false }: { text: string; isSending?: boolean }) => (
  <div className="flex animate-rise flex-col items-end gap-1.5">
    <p className={`max-w-[85%] rounded-3xl rounded-br-md bg-ox px-5 py-3.5 text-lg break-words whitespace-pre-wrap text-white transition-opacity sm:max-w-[34rem] ${isSending ? "opacity-60" : ""}`}>
      {text}
    </p>
    {isSending && <p className="px-2 text-sm text-muted">Sending…</p>}
  </div>
);

function Reply({ request, orders, isNew, isLatest }: {
  request: CustomerRequestData;
  orders: OrderSummary[];
  isNew: boolean;
  isLatest: boolean;
}) {
  const { reply, actions, isAgentWorking, status } = request;
  const missingReply = missingReplyText(request);
  return (
    <div className="flex gap-3.5">
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-mustard text-ox max-sm:hidden">
        <ReceiptIcon weight="fill" className="size-6" />
      </span>
      <div className="min-w-0 flex-1 space-y-4 pt-1.5">
        {isAgentWorking && (
          <p className="flex animate-rise items-center gap-3 text-lg font-bold">
            <InlineLoader variant="domino" size="1.5rem" color="var(--color-tomato)" />
            Looking into it
          </p>
        )}
        {reply && (
          <div className="max-w-[60ch] text-lg break-words whitespace-pre-wrap">
            {isNew && (
              <div aria-hidden data-testid="animated-reply">
                {/* The loader drops line breaks, so each line gets its own. */}
                {reply.split("\n").map((line, index) => (
                  <div key={index} className="min-h-lh">
                    {line.trim() !== "" && <TextLoader text={line} variant="cascade" color="currentColor" speed={1.6} />}
                  </div>
                ))}
              </div>
            )}
            {/* The animated text isn't readable by a screen reader, so this copy is. */}
            <p className={isNew ? "sr-only" : ""}>{reply}</p>
            {/* The reply is never updated, so it can disagree with a later decision. */}
            {actions.length > 0 && (
              <p className="mt-1 text-sm text-muted">Automatic reply. The slip below shows how it stands now.</p>
            )}
          </div>
        )}
        {missingReply && <p className="max-w-[60ch] text-lg">{missingReply}</p>}
        {actions.map((action, index) => (
          <OutcomeSlip
            key={index}
            action={action}
            order={orders.find(({ orderId }) => orderId === action.orderId)}
            isNew={isNew}
          />
        ))}
        {/* Sending another message is the way to carry on from an older answer. */}
        {isLatest && isAnswered(request) && <StillNeedHelp requestId={request.id} />}
        {status === "FOLLOW_UP" && <p className="font-bold">Our team is still working on this request.</p>}
      </div>
    </div>
  );
}

/** Goes to the end when the page opens, and again when something is added there. */
function useFollowEnd(marker: string) {
  const end = useRef<HTMLDivElement>(null);
  const hasOpened = useRef(false);
  useEffect(() => {
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    end.current?.scrollIntoView({ block: "end", behavior: hasOpened.current && !isCalm ? "smooth" : "instant" });
    hasOpened.current = true;
  }, [marker]);
  return end;
}

/** Oldest first, as in any chat. `sending` is a message the server hasn't confirmed. */
export function Conversation({ requests, orders, sending }: {
  requests: CustomerRequestData[];
  orders: OrderSummary[];
  sending: string | null;
}) {
  // Only answers that arrive while the page is open get an entrance.
  const [settledAtOpen] = useState(() => new Set(requests.filter((request) => !request.isAgentWorking).map(({ id }) => id)));
  const turns = requests.toReversed();
  const last = requests[0];
  const end = useFollowEnd([requests.length, last?.isAgentWorking, last?.actions.length, sending !== null].join());

  return (
    <div role="log" aria-label="Your requests" className="w-full max-w-3xl space-y-12 pt-8 pb-10">
      {turns.map((request) => (
        <article key={request.id} id={turnId(request.id)} className="scroll-mt-6 space-y-6">
          <p className="text-center text-sm text-muted">{formatDateTime(request.createdAt)}</p>
          <Bubble text={request.message} />
          <Reply request={request} orders={orders} isNew={!settledAtOpen.has(request.id)} isLatest={request === last && sending === null} />
        </article>
      ))}
      {sending !== null && <Bubble text={sending} isSending />}
      <div ref={end} />
    </div>
  );
}
