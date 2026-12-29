import { z } from "zod";

const MAX_MESSAGE_LENGTH = 4000;

/** What a customer may send. Also keeps a single request's LLM cost bounded. */
export const supportMessageSchema = z.string().trim().min(1).max(MAX_MESSAGE_LENGTH);
