import { succeed, withRole } from "@/api/respond";
import { getDb } from "@/db";
import { resetWithSamples } from "@/demo/samples";

/** Loading the samples takes hundreds of small queries. */
export const maxDuration = 60;

export const POST = () =>
  withRole("reviewer", async () => {
    await resetWithSamples(getDb());
    return succeed({});
  });
