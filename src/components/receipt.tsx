import type { ReactNode, Ref } from "react";

export interface ReceiptLine {
  name: string;
  value: string;
}

export type StampTone = "good" | "bad";
const STAMP: Record<StampTone, string> = {
  good: "border-leaf text-leaf",
  bad: "border-crimson text-crimson",
};

/** The bar that a receipt prints out of. */
export const ReceiptSlot = () => (
  <div aria-hidden className="relative z-10 h-3.5 rounded-full bg-ox" />
);

/** Paper that slides out from under the slot. The space is held from the start, so nothing below it moves. */
export const PrintedSlip = ({ className, children }: { className: string; children: ReactNode }) => (
  <div className={`-mt-1.5 overflow-hidden ${className}`}>
    <div className="animate-print">{children}</div>
  </div>
);

/** Lines group with a dashed rule between them, as on till paper. */
const Lines = ({ lines }: { lines: readonly ReceiptLine[] }) => (
  <ul className="border-t-2 border-dashed border-line-strong py-3">
    {lines.map(({ name, value }) => (
      <li key={name} className="flex justify-between gap-4">
        <span className="min-w-0 break-words">{name}</span>
        <span className="shrink-0 text-right">{value}</span>
      </li>
    ))}
  </ul>
);

/**
 * What a refund or cancellation comes to. The stamp says that it has happened,
 * so only pass one for a result the server has confirmed.
 */
export function Receipt({
  heading,
  groups,
  stamp,
  className = "bg-paper",
}: {
  heading: ReactNode;
  groups: readonly (readonly ReceiptLine[])[];
  stamp?: { text: string; tone: StampTone };
  className?: string;
}) {
  return (
    <div className={`serrated receipt-type relative px-6 pt-7 pb-6 text-xs leading-6 text-ink ${className}`}>
      <div className="relative pb-6 font-sans">
        {heading}
        {stamp && (
          <p
            aria-hidden
            className={`absolute -right-2 bottom-1 rotate-[-9deg] animate-stamp rounded-lg border-[3px] px-2.5 py-0.5 text-lg font-bold ${STAMP[stamp.tone]}`}
          >
            {stamp.text}
          </p>
        )}
      </div>
      {groups.filter((lines) => lines.length > 0).map((lines) => (
        <Lines key={lines[0].name} lines={lines} />
      ))}
    </div>
  );
}

/** A heading that leads with the amount, or with the words when there is none. */
export function ReceiptHeading({ amount, text, headingRef }: { amount: string | null; text: string; headingRef?: Ref<HTMLHeadingElement> }) {
  return (
    <h3 ref={headingRef} tabIndex={-1} className="rounded-lg font-bold">
      {amount && <span className="block text-4xl tracking-[-0.04em] tabular-nums">{amount} </span>}
      <span className={amount ? "text-base" : "block text-xl tracking-[-0.02em]"}>{text}</span>
    </h3>
  );
}
