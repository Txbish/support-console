"use client";

import { useState } from "react";
import { useResetDemo } from "@/client/queries";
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
      <Button variant="quiet" autoFocus={wasOpened} onClick={open}>
        Reset demo data
      </Button>
    );
  }
  return (
    <div role="group" aria-label="Reset demo data" className="flex flex-wrap items-center gap-2 text-sm">
      <span role="status">
        {reset.isError ? "Couldn't confirm the reset." : "Delete all requests, for everyone?"}
      </span>
      <Button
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
  );
}
