import { useSearchParams } from "next/navigation";
import { isQueueTab } from "@/presentation/labels";
import type { QueueTab } from "@/requests/queue";

/** The queue that is open, or that the open request was reached from. */
export function useCurrentTab(): QueueTab {
  const param = useSearchParams().get("tab");
  return isQueueTab(param) ? param : "NEEDS_REVIEW";
}
