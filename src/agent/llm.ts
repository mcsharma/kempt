import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import type { ReasoningEffort } from "./env";

export type LlmClientConfig = {
  apiKey: string;
  baseURL: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
};

export type LlmClient = {
  readonly model: string;
  readonly baseURL: string;
  complete(params: {
    messages: ChatCompletionMessageParam[];
    tools: ChatCompletionTool[];
  }): Promise<ChatCompletion>;
};

export function createLlmClient(config: LlmClientConfig): LlmClient {
  const openai = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    maxRetries: 3,
    timeout: 120_000,
  });

  return {
    model: config.model,
    baseURL: config.baseURL,
    async complete({ messages, tools }) {
      const request: ChatCompletionCreateParamsNonStreaming & {
        reasoning_effort?: ReasoningEffort;
      } = {
        model: config.model,
        messages,
        tools,
        tool_choice: "auto",
      };

      if (config.reasoningEffort) {
        request.reasoning_effort = config.reasoningEffort;
      }

      return openai.chat.completions.create(request as ChatCompletionCreateParamsNonStreaming);
    },
  };
}
