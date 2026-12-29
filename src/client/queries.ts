"use client";

import { useMutation, useQuery, useQueryClient, type QueryFunctionContext } from "@tanstack/react-query";
import type { QueueTab } from "@/requests/queue";
import {
  apiErrorCode,
  askForPerson,
  fetchCustomerRequests,
  fetchDetail,
  fetchQueue,
  fetchSession,
  resetDemo,
  sendReview,
  submitMessage,
} from "./api";

const POLL_MS = 3000;

const keys = {
  session: ["session"],
  queue: ["queue"],
  detail: (id: string) => ["detail", id],
  customerRequests: ["customer-requests"],
};

/** Asking again won't bring these back. */
const isGone = (error: unknown) =>
  error !== null && ["REQUEST_NOT_FOUND", "VALIDATION_FAILED"].includes(apiErrorCode(error));

function usePolled<T>(queryKey: readonly string[], queryFn: (context: QueryFunctionContext) => Promise<T>) {
  const query = useQuery({
    queryKey,
    queryFn,
    refetchInterval: ({ state }) => (isGone(state.error) ? false : POLL_MS),
  });
  return {
    data: query.data,
    updatedAt: query.dataUpdatedAt,
    isMissing: isGone(query.error),
    /** From the first failed attempt, because retries can take a minute to give up. */
    isFailing: query.isError || query.failureCount > 0,
    /** Counted, because with no data each new attempt clears the error. */
    hasFailedToLoad: query.data === undefined && query.errorUpdateCount > 0,
  };
}

/** Polled because focus isn't enough: two windows side by side are both visible. */
export const useSession = () => usePolled(keys.session, ({ signal }) => fetchSession(signal));

export const useQueue = (tab: QueueTab) =>
  usePolled([...keys.queue, tab], ({ signal }) => fetchQueue(tab, signal));

export const useDetail = (id: string) =>
  usePolled(keys.detail(id), ({ signal }) => fetchDetail(id, signal));

export const useCustomerRequests = () =>
  usePolled(keys.customerRequests, ({ signal }) => fetchCustomerRequests(signal));

/** Nothing on screen changes until the server answers. */
export function useReviewDecision(requestId: string) {
  const client = useQueryClient();
  const queryKey = keys.detail(requestId);
  return useMutation({
    mutationFn: sendReview,
    onSuccess: async (reply) => {
      // A poll that started before the decision would put the old state back.
      await client.cancelQueries({ queryKey });
      if (reply.request) client.setQueryData(queryKey, reply.request);
      else void client.invalidateQueries({ queryKey });
      void client.invalidateQueries({ queryKey: keys.queue });
    },
    onError: () => void client.invalidateQueries({ queryKey }),
  });
}

export function useSubmitMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: submitMessage,
    // On failure too: the request may have been saved before the reply was lost.
    onSettled: () => client.invalidateQueries({ queryKey: keys.customerRequests }),
  });
}

export function useAskForPerson() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: askForPerson,
    onSettled: () => client.invalidateQueries({ queryKey: keys.customerRequests }),
  });
}

export function useResetDemo() {
  const client = useQueryClient();
  return useMutation({ mutationFn: resetDemo, onSettled: () => client.invalidateQueries() });
}
