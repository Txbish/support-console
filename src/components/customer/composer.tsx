"use client";

import { InlineLoader } from "generative-loaders";
import { useId, type Ref } from "react";
import { ArrowUpIcon } from "@/components/icons";
import { MAX_MESSAGE_LENGTH } from "@/presentation/customer";
import { Notice } from "../ui";

export function Composer({ fieldRef, draft, isSending, isShownInChat, problem, onChange, onSend }: {
  fieldRef: Ref<HTMLTextAreaElement>;
  draft: string;
  isSending: boolean;
  /** Whether the chat above already shows the message being sent. */
  isShownInChat: boolean;
  problem: { title: string; body: string } | null;
  onChange: (draft: string) => void;
  onSend: () => void;
}) {
  const id = useId();
  const canSend = !isSending && draft.trim() !== "";
  return (
    <form
      className="w-full max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSend();
      }}
    >
      <div role="status" className="empty:hidden">
        {problem && (
          <div className="pb-3">
            <Notice tone="bad" title={problem.title}>
              {problem.body}
            </Notice>
          </div>
        )}
      </div>
      <div className="flex items-end gap-2 rounded-[1.75rem] bg-blush p-2.5 pl-5 ring-2 ring-control transition-shadow ring-inset focus-within:ring-ox">
        <label htmlFor={id} className="sr-only">
          How can we help?
        </label>
        <textarea
          id={id}
          ref={fieldRef}
          rows={1}
          required
          maxLength={MAX_MESSAGE_LENGTH}
          aria-describedby={`${id}-hint`}
          placeholder="Tell us what's wrong"
          value={isSending && isShownInChat ? "" : draft}
          readOnly={isSending}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            // Enter also confirms a word in Japanese, Chinese and Korean keyboards.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (canSend) onSend();
          }}
          className="field-sizing-content max-h-52 min-h-13 flex-1 resize-none bg-transparent py-3 text-lg outline-none"
        />
        <button
          type="submit"
          aria-label={isSending ? "Sending" : "Send request"}
          disabled={!canSend}
          className="flex size-13 shrink-0 items-center justify-center rounded-full bg-tomato text-white transition-[background-color,scale,opacity] duration-200 ease-spring enabled:hover:bg-tomato-deep enabled:active:scale-90 disabled:bg-pink-deep disabled:text-ox"
        >
          {isSending ? <InlineLoader variant="domino" size="1.4rem" /> : <ArrowUpIcon aria-hidden weight="bold" className="size-6" />}
        </button>
      </div>
      <p id={`${id}-hint`} className="px-3 pt-2.5 text-center text-sm text-balance text-muted">
        Each message is a request of its own, so include the order number. A person checks what we can&apos;t settle
        automatically.
      </p>
    </form>
  );
}
