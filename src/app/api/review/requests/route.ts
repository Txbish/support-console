import { succeed, withRole } from "@/api/respond";
import { getDb } from "@/db";
import { listQueue, queueTabSchema } from "@/requests/queue";

export const GET = (request: Request) =>
  withRole("reviewer", async () => {
    const tab = queueTabSchema.parse(new URL(request.url).searchParams.get("tab") ?? undefined);
    return succeed(await listQueue(getDb(), tab));
  });
