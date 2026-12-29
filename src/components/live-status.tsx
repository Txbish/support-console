import { formatTime } from "@/presentation/format";
import { Notice } from "./ui";

/** Says so when the screen may be out of date, instead of showing old data as current. */
export function LiveStatus({ isFailing, updatedAt }: { isFailing: boolean; updatedAt: number }) {
  return (
    <div role="status" className="empty:hidden">
      {isFailing && (
        <div className="pb-4">
          <Notice tone="waiting" title="Can't reach the server">
            This is how things stood at {formatTime(updatedAt)}. Trying again every few seconds.
          </Notice>
        </div>
      )}
    </div>
  );
}
