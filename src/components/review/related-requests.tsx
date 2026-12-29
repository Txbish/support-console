import Link from "next/link";
import type { Detail } from "@/client/serialized";
import { isRepeat } from "@/presentation/decision";
import { elapsed } from "@/presentation/format";
import { REQUEST_STATUS } from "@/presentation/labels";
import type { QueueTab } from "@/requests/queue";
import { Badge } from "../ui";

/** So that two reviewers don't each send the same replacement. */
export function RelatedRequests({ request, now, tab }: { request: Detail; now: number; tab: QueueTab }) {
  if (request.related.length === 0) return null;
  return (
    <section aria-labelledby="related-requests" className="border-t-2 border-line py-6">
      <h2 id="related-requests" className="text-lg font-bold tracking-[-0.01em]">Other requests from this customer</h2>
      <p className="text-muted">Check these first, in case they ask for the same thing.</p>
      <ul className="-mx-3 mt-2">
        {request.related.map((other) => (
          <li key={other.id}>
            <Link
              href={`/review/${other.id}?tab=${tab}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl px-3 py-2.5 transition-colors hover:bg-pink"
            >
              <span className="line-clamp-2 min-w-0 flex-1 basis-60 font-bold break-words">{other.message}</span>
              {isRepeat(request, other) && <Badge label={{ text: "Same message", tone: "waiting" }} />}
              <Badge label={REQUEST_STATUS[other.status]} />
              <span className="text-sm text-muted tabular-nums">{elapsed(other.createdAt, now)} ago</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
