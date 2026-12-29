import type { Metadata } from "next";
import { QueueView } from "@/components/review/queue-view";
import { QUEUE_TAB_LABELS } from "@/presentation/labels";
import { queueTabSchema } from "@/requests/queue";

type Props = PageProps<"/review">;

const readTab = async (searchParams: Props["searchParams"]) =>
  queueTabSchema.catch("NEEDS_REVIEW").parse((await searchParams).tab);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: QUEUE_TAB_LABELS[await readTab(searchParams)] };
}

export default async function QueuePage({ searchParams }: Props) {
  return <QueueView tab={await readTab(searchParams)} />;
}
