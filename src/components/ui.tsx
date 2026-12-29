import type { ComponentProps, ReactNode } from "react";
import type { Label, Tone } from "@/presentation/labels";

const BUTTON = {
  primary: "bg-accent text-white border-accent px-3.5 enabled:hover:bg-accent-strong",
  secondary: "bg-surface text-ink border-control px-3.5 enabled:hover:bg-accent-soft",
  quiet: "bg-transparent text-accent border-transparent px-1 underline-offset-4 enabled:hover:underline",
} as const;

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof BUTTON }) {
  return (
    <button
      type="button"
      className={`min-h-10 rounded-md border py-2 text-sm leading-5 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${BUTTON[variant]} ${className}`}
      {...props}
    />
  );
}

const BADGE: Record<Tone, string> = {
  neutral: "bg-canvas text-muted",
  waiting: "bg-waiting-soft text-waiting",
  good: "bg-good-soft text-good",
  bad: "bg-bad-soft text-bad",
};

export const Badge = ({ label }: { label: Label }) => (
  <span className={`inline-block rounded px-2 py-0.5 text-[0.8125rem] font-medium ${BADGE[label.tone]}`}>
    {label.text}
  </span>
);

const NOTICE = {
  info: "bg-accent-soft text-ink",
  good: "bg-good-soft text-good",
  waiting: "bg-waiting-soft text-waiting",
  bad: "bg-bad-soft text-bad",
} as const;

export function Notice({
  tone,
  title,
  children,
}: {
  tone: keyof typeof NOTICE;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={`rounded-md px-4 py-3 text-sm ${NOTICE[tone]}`}>
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-5 first:border-t-0 sm:px-6">
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export const Panel = ({ children }: { children: ReactNode }) => (
  <div className="rounded-lg border border-line bg-surface">{children}</div>
);

export function Skeleton({ rows, label }: { rows: number; label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="space-y-2 border-t border-line px-6 py-4 first:border-t-0">
          <div className="h-4 w-2/5 rounded bg-line" />
          <div className="h-3 w-3/5 rounded bg-line" />
        </div>
      ))}
    </div>
  );
}
