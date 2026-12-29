"use client";

import { Button } from "@/components/ui";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold">This page couldn&apos;t load</h1>
      <p className="mt-2 mb-6 text-muted">
        The server had a problem. If you had just made a decision, open the request again to see whether
        it was saved.
      </p>
      <Button variant="primary" onClick={() => retry()}>
        Try again
      </Button>
    </main>
  );
}
