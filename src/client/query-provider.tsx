"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiErrorCode } from "./api";
import { loadPage } from "./load-page";

const MAX_RETRIES = 2;

/** The sign-in page sends anyone who is still signed in to the right place. */
function leaveIfSignedOut(error: unknown) {
  if (apiErrorCode(error) === "UNAUTHORIZED") loadPage("/");
}

const createQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({ onError: leaveIfSignedOut }),
    mutationCache: new MutationCache({ onError: leaveIfSignedOut }),
    defaultOptions: {
      // "always": by default, going offline pauses polling without an error, and
      // queues decisions to send later. Both would mislead a reviewer.
      queries: {
        networkMode: "always",
        retry: (count, error) => apiErrorCode(error) === "NO_RESPONSE" && count < MAX_RETRIES,
      },
      mutations: { networkMode: "always", retry: false },
    },
  });

let browserClient: QueryClient | undefined;

function getQueryClient() {
  // Never share one between users on the server.
  if (typeof window === "undefined") return createQueryClient();
  browserClient ??= createQueryClient();
  return browserClient;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={getQueryClient()}>{children}</QueryClientProvider>;
}
