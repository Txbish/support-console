/** Some models copy a tool's result into their reply, wrapped in tags that don't always match. */
const TAGGED_BLOCK = /(?:\b\w+=)?<([a-z]\w*)>[\s\S]*?<\/[a-z]\w*>/gi;

/** JSON, tags, and names like SENT_TO_HUMAN or propose_refund. None belong in a plain-text reply. */
const INTERNALS = /[{}<>]|\w_\w|\bEXECUTED\b/;

/**
 * The part of the model's text a customer may see. Null if internals are still
 * in it: the outcome comes from our own records, so no reply is a safe one.
 */
export function customerReply(text: string): string | null {
  const reply = text.replace(TAGGED_BLOCK, "").trim();
  return reply === "" || INTERNALS.test(reply) ? null : reply;
}
