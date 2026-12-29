import { describe, expect, it } from "vitest";
import { customerReply } from "@/agent/customer-reply";

describe("customerReply", () => {
  it("keeps an ordinary reply as it is", () => {
    const reply = "Your refund of £42.00 is done.\n\nIt can take 3-5 days (sometimes longer) to arrive.";
    expect(customerReply(`  ${reply}\n`)).toBe(reply);
  });

  it("drops a copied tool result and keeps the reply around it", () => {
    // Word for word what gemini-3.5-flash-lite sent.
    const leaked = 'opaque=<response>\n{"ok":true,"outcome":"SENT_TO_HUMAN"}\n</opaque>\nHello! A colleague will review your message.';
    expect(customerReply(leaked)).toBe("Hello! A colleague will review your message.");
  });

  it.each([
    ["bare JSON", '{"ok":true,"outcome":"EXECUTED"}\nAll done.'],
    ["an unclosed tag", "<response>\nAll done."],
    ["an outcome code", "The outcome was SENT_TO_HUMAN."],
    ["a tool's name", "I called propose_refund for you."],
    ["nothing", "  \n"],
  ])("shows no reply rather than one with %s", (_, text) => {
    expect(customerReply(text)).toBeNull();
  });
});
