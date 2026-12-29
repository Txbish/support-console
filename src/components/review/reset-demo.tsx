"use client";

import { useState } from "react";
import { useResetDemo } from "@/client/queries";
import { ArrowCounterClockwiseIcon } from "@/components/icons";
import { BAR_BUTTON } from "../account-controls";
import { Button } from "../ui";

export function ResetDemo() {
  const [isConfirming, setIsConfirming] = useState(false);
  const [wasOpened, setWasOpened] = useState(false);
  const reset = useResetDemo();

  function open() {
    setIsConfirming(true);
    setWasOpened(true);
  }

  if (!isConfirming) {
    return (
      // Each button replaces the other, so focus has to be passed along.
      <button type="button" autoFocus={wasOpened} title="Reset demo data" className={BAR_BUTTON} onClick={open}>
        <ArrowCounterClockwiseIcon aria-hidden weight="bold" className="size-5" />
        <span className="max-2xl:sr-only">Reset demo data</span>
      </button>
    );
  }
  return (
    <>
      {/* Keeps the button's place in the bar. */}
      <span aria-hidden className={`${BAR_BUTTON} bg-ox-lift`}>
        <ArrowCounterClockwiseIcon weight="bold" className="size-5" />
      </span>
      <div
        role="group"
        aria-label="Reset demo data"
        className="fixed top-18 right-4 z-20 w-72 animate-rise rounded-3xl bg-paper p-5 shadow-lift sm:right-6"
      >
        <p role="status" className="text-lg font-bold">
          {reset.isError ? "Couldn't confirm the reset." : "Delete all requests, for everyone?"}
        </p>
        <p className="mt-1 text-muted">This also loads fresh sample requests.</p>
        <div className="mt-4 flex flex-col gap-2">
          <Button
            variant="danger"
            isLoading={reset.isPending}
            disabled={reset.isPending}
            onClick={() => reset.mutate(undefined, { onSuccess: () => setIsConfirming(false) })}
          >
            {reset.isPending ? "Resetting…" : "Delete and reset"}
          </Button>
          <Button
            variant="quiet"
            autoFocus
            disabled={reset.isPending}
            onClick={() => {
              reset.reset();
              setIsConfirming(false);
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    </>
  );
}
