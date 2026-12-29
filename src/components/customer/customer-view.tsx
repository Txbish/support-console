"use client";

import { useRef, useState } from "react";
import type { Account } from "@/auth/accounts";
import { apiErrorCode } from "@/client/api";
import { useCustomerRequests, useSubmitMessage } from "@/client/queries";
import { draftForOrder, submitProblem, type OrderSummary } from "@/presentation/customer";
import { AccountControls } from "../account-controls";
import { Brand } from "../brand";
import { LiveStatus } from "../live-status";
import { Loading, Notice } from "../ui";
import { Composer } from "./composer";
import { Conversation } from "./conversation";
import { OrdersDialog } from "./orders-dialog";
import { RequestSidebar } from "./request-sidebar";
import { Welcome } from "./welcome";

/** Looks like any chat, but each message is a request that the agent handles by itself. */
export function CustomerView({ account, initialOrders }: { account: Account; initialOrders: OrderSummary[] }) {
  const { data, updatedAt, isFailing, hasFailedToLoad } = useCustomerRequests();
  const orders = data?.orders ?? initialOrders;
  const submit = useSubmitMessage();
  const [draft, setDraft] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const sending = submit.isPending ? submit.variables : null;
  const isEmpty = data?.requests.length === 0 && sending === null;

  function send() {
    submit.mutate(draft.trim(), { onSuccess: () => setDraft("") });
  }

  function pickOrder(order: OrderSummary) {
    // The message on its way to the server must stay as it was sent.
    if (!submit.isPending) setDraft(draftForOrder(draft, order, orders));
    field.current?.focus();
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 bg-ox px-4 py-3 sm:px-6">
        <Brand href="/requests" name="Support" />
        <AccountControls account={account} />
      </header>
      <div className="min-h-0 flex-1 lg:grid lg:grid-cols-[19rem_minmax(0,1fr)]">
        <RequestSidebar
          requests={data?.requests ?? []}
          orders={orders}
          onNew={() => field.current?.focus()}
          onPickOrder={pickOrder}
        />
        <main className="flex h-full min-h-0 flex-col bg-paper lg:rounded-tl-[1.75rem]">
          <h1 className="sr-only">Contact support</h1>
          <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 sm:px-8">
            {!data && !hasFailedToLoad && <Loading label="Loading your requests" />}
            {hasFailedToLoad && (
              <div className="w-full max-w-3xl py-8">
                <Notice tone="bad" title="Couldn't load your requests">
                  Trying again every few seconds.
                </Notice>
              </div>
            )}
            {isEmpty && <Welcome name={account.name} orders={orders} onPickOrder={pickOrder} />}
            {data && !isEmpty && <Conversation requests={data.requests} orders={orders} sending={sending} />}
          </div>
          <div className="flex flex-col items-center px-4 pt-1 pb-4 sm:px-8">
            <div className="w-full max-w-3xl">
              {data && <LiveStatus isFailing={isFailing} updatedAt={updatedAt} />}
              {!data && submit.isSuccess && (
                <p role="status" className="pb-3 font-bold">
                  Request sent. It will show here once your requests load.
                </p>
              )}
              <div className="pb-3 lg:hidden">
                <OrdersDialog orders={orders} onPick={pickOrder} />
              </div>
            </div>
            <Composer
              fieldRef={field}
              draft={draft}
              isSending={submit.isPending}
              isShownInChat={data !== undefined}
              problem={submit.isError ? submitProblem(apiErrorCode(submit.error)) : null}
              onChange={setDraft}
              onSend={send}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
