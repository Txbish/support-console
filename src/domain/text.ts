import { z } from "zod";

/** Text a person typed. Postgres can't store the NUL character, so refuse it here. */
export const typedText = (maxLength: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maxLength)
    .refine((text) => !text.includes("\0"));
