import { InlineLoader } from "generative-loaders";
import type { ComponentProps, ReactNode } from "react";
import { CheckCircleIcon, ClockIcon, InfoIcon, MinusIcon, WarningCircleIcon, type Icon } from "@/components/icons";
import type { Label, Tone } from "@/presentation/labels";

const BUTTON = {
  primary: "bg-tomato text-white enabled:hover:bg-tomato-deep",
  secondary: "bg-pink-deep text-ox enabled:hover:bg-line-strong",
  danger: "bg-ox text-white enabled:hover:bg-ox-lift",
  quiet: "bg-transparent text-muted enabled:hover:bg-pink-deep enabled:hover:text-ox",
} as const;
export type ButtonVariant = keyof typeof BUTTON;

const SIZE = {
  md: "min-h-11 gap-2 rounded-2xl px-4 py-2 text-base",
  lg: "min-h-15 gap-2.5 rounded-[1.125rem] px-5 py-2.5 text-lg",
} as const;

export function Button({
  variant = "secondary",
  size = "md",
  isLoading = false,
  className = "",
  children,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: keyof typeof SIZE; isLoading?: boolean }) {
  return (
    <button
      type="button"
      aria-busy={isLoading || undefined}
      className={`inline-flex items-center justify-center font-bold transition-[background-color,scale,opacity] duration-200 ease-spring enabled:active:scale-[0.97] disabled:cursor-not-allowed aria-busy:cursor-progress ${SIZE[size]} ${isLoading ? "" : "disabled:opacity-50"} ${BUTTON[variant]} ${className}`}
      {...props}
    >
      {isLoading && <InlineLoader variant="domino" size="1.2em" />}
      {children}
    </button>
  );
}

const TONE: Record<Tone, string> = {
  neutral: "bg-ox-lift text-white",
  info: "bg-cobalt-soft text-cobalt",
  waiting: "bg-mustard text-ink",
  good: "bg-leaf-soft text-leaf",
  bad: "bg-crimson text-white",
};

const TONE_ICON: Record<Tone, Icon> = {
  neutral: MinusIcon,
  info: InfoIcon,
  waiting: ClockIcon,
  good: CheckCircleIcon,
  bad: WarningCircleIcon,
};

export const Badge = ({ label }: { label: Label }) => {
  const ToneIcon = TONE_ICON[label.tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-2 text-sm font-bold whitespace-nowrap ${TONE[label.tone]}`}>
      <ToneIcon aria-hidden weight="fill" className="size-4 shrink-0" />
      {label.text}
    </span>
  );
};

export type NoticeTone = Exclude<Tone, "neutral">;

const NOTICE_BODY: Record<NoticeTone, string> = {
  info: "text-ink",
  waiting: "text-ink",
  good: "text-ink",
  bad: "text-white",
};

export function Notice({ tone, title, children }: { tone: NoticeTone; title: string; children?: ReactNode }) {
  const ToneIcon = TONE_ICON[tone];
  return (
    <div className={`flex animate-rise gap-3 rounded-2xl px-4 py-3.5 ${TONE[tone]}`}>
      <ToneIcon aria-hidden weight="fill" className="mt-px size-5 shrink-0" />
      <div className="min-w-0">
        <p className="font-bold">{title}</p>
        {children && <div className={`mt-0.5 ${NOTICE_BODY[tone]}`}>{children}</div>}
      </div>
    </div>
  );
}

const AVATAR = [
  "bg-tomato text-white",
  "bg-leaf text-white",
  "bg-mustard text-ink",
  "bg-cobalt text-white",
  "bg-ox-lift text-white",
] as const;

/** The same person always gets the same colour. */
const avatarColour = (name: string) =>
  AVATAR[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % AVATAR.length];

export function Avatar({ name, className = "size-10 text-sm" }: { name: string; className?: string }) {
  const initials = name
    .split(" ")
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("");
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${avatarColour(name)} ${className}`}
    >
      {initials}
    </span>
  );
}

export const TextArea = ({ className = "", ...props }: ComponentProps<"textarea">) => (
  <textarea
    className={`block w-full rounded-2xl border-2 border-control bg-paper px-4 py-3 text-base hover:border-ox focus-visible:border-cobalt focus-visible:outline-0 disabled:bg-blush disabled:text-muted aria-invalid:border-crimson pointer-coarse:text-lg ${className}`}
    {...props}
  />
);

export function EmptyState({ icon: EmptyIcon, title, children }: { icon: Icon; title: string; children?: ReactNode }) {
  return (
    <div className="flex animate-rise flex-col items-center px-6 py-24 text-center">
      <EmptyIcon aria-hidden weight="duotone" className="size-16 text-tomato" />
      <p className="mt-4 text-xl font-bold tracking-[-0.02em]">{title}</p>
      {children && <p className="mt-1.5 max-w-[44ch] text-balance text-muted">{children}</p>}
    </div>
  );
}

export const Loading = ({ label }: { label: string }) => (
  <div role="status" className="my-auto flex items-center justify-center gap-3 px-6 py-24 text-lg font-bold text-ox">
    <InlineLoader variant="domino" size="1.5rem" color="var(--color-tomato)" />
    {label}
  </div>
);
