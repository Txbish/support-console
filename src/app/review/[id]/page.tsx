import { requireRole } from "@/auth/require-role";
import { ReviewView } from "@/components/review/review-view";
import { queueTabSchema } from "@/requests/queue";

export default async function ReviewPage({ params, searchParams }: PageProps<"/review/[id]">) {
  const [{ id }, { tab }, reviewer] = await Promise.all([params, searchParams, requireRole("reviewer")]);
  // The key drops one request's drafts and messages before showing the next.
  return (
    <ReviewView
      key={id}
      requestId={id}
      viewer={reviewer.name}
      backTo={queueTabSchema.catch("NEEDS_REVIEW").parse(tab)}
    />
  );
}
