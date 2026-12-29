import { typedText } from "./text";

const MAX_MESSAGE_LENGTH = 4000;

/** What a customer may send. Also keeps a single request's LLM cost bounded. */
export const supportMessageSchema = typedText(MAX_MESSAGE_LENGTH);
