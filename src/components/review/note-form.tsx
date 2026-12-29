"use client";

import { useId, useRef, useState } from "react";
import { Button, TextArea, type ButtonVariant } from "../ui";

const MAX_NOTE_LENGTH = 1000;

export interface NoteChoice<Outcome extends string> {
  outcome: Outcome;
  label: string;
  variant?: ButtonVariant;
}

/** A required note, then one button per outcome so that each says what it does. */
export function NoteForm<Outcome extends string>({
  label,
  choices,
  isBusy,
  submitting,
  onSubmit,
  onCancel,
}: {
  label: string;
  choices: readonly NoteChoice<Outcome>[];
  isBusy: boolean;
  /** The choice now waiting for the server, if it was made here. */
  submitting: Outcome | null;
  onSubmit: (outcome: Outcome, note: string) => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState("");
  const [isMissing, setIsMissing] = useState(false);

  function submit(outcome: Outcome) {
    if (note.trim()) return onSubmit(outcome, note.trim());
    setIsMissing(true);
    field.current?.focus();
  }

  return (
    <div>
      <label htmlFor={id} className="font-bold">
        {label}
      </label>
      <TextArea
        id={id}
        ref={field}
        rows={3}
        // Only when a click opened this form. Otherwise it would steal focus.
        autoFocus={onCancel !== undefined}
        maxLength={MAX_NOTE_LENGTH}
        value={note}
        disabled={isBusy}
        aria-required
        aria-invalid={isMissing}
        aria-describedby={isMissing ? `${id}-error` : undefined}
        onChange={(event) => {
          setNote(event.target.value);
          setIsMissing(false);
        }}
        className="mt-1.5"
      />
      {isMissing && (
        <p id={`${id}-error`} className="mt-1.5 font-bold text-crimson">
          Add a note first, so others know why.
        </p>
      )}
      <div className="mt-3 flex flex-col gap-2">
        {choices.map((choice) => (
          <Button
            key={choice.outcome}
            variant={choice.variant}
            isLoading={submitting === choice.outcome}
            disabled={isBusy}
            onClick={() => submit(choice.outcome)}
          >
            {choice.label}
          </Button>
        ))}
        {onCancel && (
          <Button variant="quiet" disabled={isBusy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
