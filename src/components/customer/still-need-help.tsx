"use client";

import { useAskForPerson } from "@/client/queries";
import { Button } from "../ui";

/** The agent decides what counts as answered, so the customer can disagree. */
export function StillNeedHelp({ requestId }: { requestId: string }) {
  const { mutate, isPending, isError } = useAskForPerson();
  return (
    <div className="space-y-2">
      <Button isLoading={isPending} disabled={isPending} onClick={() => mutate(requestId)}>
        I still need help
      </Button>
      <p role="alert" className="text-sm font-bold text-crimson">
        {isError && "We couldn't confirm that. It's safe to try again."}
      </p>
    </div>
  );
}
