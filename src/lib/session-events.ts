import type { AgentSessionEventType, AgentSessionStatus } from "@/generated/prisma/enums";

// Shared event payload shapes written by `src/agent/` and rendered by the session viewer UI.

export type StepTokenUsage = {
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
};

export type PromptEventPayload = {
  systemPrompt: string;
  userPrompt: string;
};

export type AssistantEventPayload = {
  content: string | null;
  finishReason: string | null;
  toolCalls: Array<{
    id: string;
    name: string;
    arguments: string;
  }>;
  usage: StepTokenUsage | null;
};

export type ToolCallEventPayload = {
  toolCallId: string;
  name: string;
  arguments: string;
  parsedArgs: Record<string, unknown> | null;
  resultKind: "continue" | "finish" | "fail";
  output: string;
  isError: boolean;
  /** Present when name === "finish" and accepted. */
  commitTitle?: string;
  commitBody?: string;
  summary?: string;
  /** Present when name === "fail". */
  reason?: string;
};

export type NudgeEventPayload = {
  message: string;
};

export type ErrorEventPayload = {
  message: string;
};

export type SessionEventPayloadByType = {
  [AgentSessionEventType.PROMPT]: PromptEventPayload;
  [AgentSessionEventType.ASSISTANT]: AssistantEventPayload;
  [AgentSessionEventType.TOOL_CALL]: ToolCallEventPayload;
  [AgentSessionEventType.NUDGE]: NudgeEventPayload;
  [AgentSessionEventType.ERROR]: ErrorEventPayload;
};

export type RecordedSessionEvent = {
  [K in AgentSessionEventType]: {
    step: number;
    type: K;
    payload: SessionEventPayloadByType[K];
    durationMs?: number;
  };
}[AgentSessionEventType];

export type SerializedSessionEvent = {
  id: string;
  seq: number;
  step: number;
  type: AgentSessionEventType;
  payload: unknown;
  durationMs: number | null;
  createdAt: string;
};

export type SerializedAgentSessionDetail = {
  id: string;
  changeRequestId: string;
  attempt: number;
  model: string;
  status: AgentSessionStatus;
  branchName: string | null;
  baseCommitSha: string | null;
  diffPatch: string | null;
  summary: string | null;
  failureReason: string | null;
  steps: number;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  startedAt: string;
  finishedAt: string | null;
  events: SerializedSessionEvent[];
};
