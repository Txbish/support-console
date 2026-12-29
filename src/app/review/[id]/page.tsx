import { requireRole } from "@/auth/require-role";
import { ReviewView } from "@/components/review/review-view";

export default async function ReviewPage({ params }: PageProps<"/review/[id]">) {
  const [{ id }, reviewer] = await Promise.all([params, requireRole("reviewer")]);
  // The key drops one request's drafts and messages before showing the next.
  return <ReviewView key={id} requestId={id} viewer={reviewer.name} />;
}
