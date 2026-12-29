"use client";

import { StandalonePage } from "@/components/standalone-page";
import { Button } from "@/components/ui";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <StandalonePage
      title="This page couldn't load"
      description="The server had a problem. If you had just made a decision, open the request again to see whether it was saved."
    >
      <Button variant="primary" onClick={() => retry()}>
        Try again
      </Button>
    </StandalonePage>
  );
}
