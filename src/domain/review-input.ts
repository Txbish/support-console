import { z } from "zod";
import { typedText } from "./text";

const MAX_NOTE_LENGTH = 1000;
const note = typedText(MAX_NOTE_LENGTH);

export const approvalSchema = z.object({
  expectedOrderVersion: z.int().positive(),
  note: note.optional(),
});
export const rejectionSchema = z.object({ note, outcome: z.enum(["CLOSE", "FOLLOW_UP"]) });
export const resolutionSchema = z.object({
  note,
  expectedStatus: z.enum(["OPEN", "FOLLOW_UP"]),
  outcome: z.enum(["RESOLVED", "CLOSED", "FOLLOW_UP"]),
});
