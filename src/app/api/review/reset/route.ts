import { succeed, withRole } from "@/api/respond";
import { getDb } from "@/db";
import { resetDemoData } from "@/db/seed";

export const POST = () =>
  withRole("reviewer", async () => {
    await resetDemoData(getDb());
    return succeed({});
  });
