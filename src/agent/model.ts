import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { z } from "zod";

/** A resolved model, as opposed to an ID the SDK would send to its own gateway. */
export type AgentModel = Exclude<LanguageModel, string>;

const modelEnvSchema = z.object({
  LLM_BASE_URL: z.url({ protocol: /^https?$/ }),
  LLM_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().min(1),
});

/** Works with any OpenAI-compatible provider, so switching is configuration only. */
export function getAgentModel(): AgentModel {
  const env = modelEnvSchema.safeParse(process.env);
  if (!env.success) {
    // Names only: the values include a key.
    const names = env.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Missing or invalid: ${names}. See .env.example.`);
  }
  const provider = createOpenAICompatible({
    name: "llm",
    baseURL: env.data.LLM_BASE_URL,
    apiKey: env.data.LLM_API_KEY,
  });
  return provider.chatModel(env.data.LLM_MODEL);
}
