import { MockLanguageModelV4 } from "ai/test";

type Generate = MockLanguageModelV4["doGenerate"];
type Reply = Awaited<ReturnType<Generate>>;
type Turn = Reply | Generate;

const usage: Reply["usage"] = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

export const says = (text: string, reason: Reply["finishReason"]["unified"] = "stop"): Reply => ({
  content: [{ type: "text", text }],
  finishReason: { unified: reason, raw: undefined },
  usage,
  warnings: [],
});

/** One reply that calls each tool in order. */
export const calls = (...toolCalls: [toolName: string, input: object][]): Reply => ({
  content: toolCalls.map(([toolName, input]) => ({
    type: "tool-call",
    toolCallId: crypto.randomUUID(),
    toolName,
    input: JSON.stringify(input),
  })),
  finishReason: { unified: "tool-calls", raw: undefined },
  usage,
  warnings: [],
});

/** Plays one turn per model call, then repeats the last. It stands in for an LLM that does anything at all. */
export function scriptedModel(...turns: Turn[]) {
  let index = 0;
  return new MockLanguageModelV4({
    modelId: "scripted",
    doGenerate: async (options) => {
      const turn = turns[Math.min(index, turns.length - 1)];
      index += 1;
      return typeof turn === "function" ? turn(options) : turn;
    },
  });
}

/** A provider that never answers, but does respect cancellation. */
export const hangs: Generate = ({ abortSignal }) =>
  new Promise((_, reject) => {
    abortSignal?.addEventListener("abort", () => reject(abortSignal.reason), { once: true });
  });

/** Everything the model was sent, for checking what it could have learned. */
export const promptsSeenBy = (model: MockLanguageModelV4) =>
  JSON.stringify(model.doGenerateCalls.map((call) => call.prompt));
