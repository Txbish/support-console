import { QueueView } from "@/components/review/queue-view";
import { queueTabSchema } from "@/requests/queue";

export default async function QueuePage({ searchParams }: PageProps<"/review">) {
  const tab = queueTabSchema.catch("NEEDS_REVIEW").parse((await searchParams).tab);
  return <QueueView tab={tab} />;
}
