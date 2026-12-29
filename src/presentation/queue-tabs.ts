import type { QueueTab } from "@/requests/queue";

/** The order on screen. */
export const QUEUE_TAB_ORDER: readonly QueueTab[] = ["NEEDS_REVIEW", "FOLLOW_UP", "EXECUTED", "REFUSED", "ALL"];

/** Only these two hold work that someone is waiting on. */
export const isWaitingTab = (tab: QueueTab) => tab === "NEEDS_REVIEW" || tab === "FOLLOW_UP";
