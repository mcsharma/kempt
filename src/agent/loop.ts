import fs from "node:fs/promises";
import path from "node:path";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { AgentSessionEventType } from "@/generated/prisma/enums";
import type { RecordedSessionEvent, StepTokenUsage } from "@/lib/session-events";
import type { LlmClient } from "./llm";
import { AGENT_TOOLS, dispatchToolCall } from "./tools";
import type { Workspace } from "./workspace";

export type TokenUsage = StepTokenUsage;

export type AgentLoopResult =
  | {
      outcome: "finished";
      commitTitle: string;
      commitBody?: string;
      summary: string;
      steps: number;
      usage: TokenUsage;
    }
  | {
      outcome: "failed";
      reason: string;
      steps: number;
      usage: TokenUsage;
    }
  | {
      outcome: "max_steps";
      steps: number;
      usage: TokenUsage;
    };

export type LoopLogger = (message: string) => void;
export type SessionEventCallback = (event: RecordedSessionEvent) => Promise<void> | void;

function parseArgsObject(rawArgs: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(rawArgs);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function summarizeToolArgs(rawArgs: string): string {
  const parsed = parseArgsObject(rawArgs);
  if (!parsed) {
    return "";
  }
  if (typeof parsed.path === "string") {
    return parsed.path;
  }
  if (typeof parsed.command === "string") {
    const cmd = parsed.command.replace(/\s+/g, " ").trim();
    return cmd.length > 70 ? `${cmd.slice(0, 70)}...` : cmd;
  }
  if (typeof parsed.pattern === "string") {
    return `/${parsed.pattern}/`;
  }
  if (typeof parsed.dir === "string") {
    return parsed.dir;
  }
  if (typeof parsed.commit_title === "string") {
    return `"${parsed.commit_title}"`;
  }
  if (typeof parsed.reason === "string") {
    return parsed.reason.slice(0, 70);
  }
  return "";
}

function isToolOutputError(toolName: string, output: string): boolean {
  if (output.startsWith("Error:")) {
    return true;
  }
  if (toolName === "run_command" && /^exit_code:\s*[1-9]/.test(output)) {
    return true;
  }
  return false;
}

async function appendTranscript(transcriptPath: string | undefined, record: unknown) {
  if (!transcriptPath) {
    return;
  }
  await fs.mkdir(path.dirname(transcriptPath), { recursive: true });
  await fs.appendFile(transcriptPath, `${JSON.stringify(record)}\n`, "utf8");
}

export async function runAgentLoop(params: {
  llm: LlmClient;
  workspace: Workspace;
  systemPrompt: string;
  userPrompt: string;
  maxSteps: number;
  transcriptPath?: string;
  onEvent?: SessionEventCallback;
  log?: LoopLogger;
}): Promise<AgentLoopResult> {
  const { llm, workspace, systemPrompt, userPrompt, maxSteps, transcriptPath, onEvent } = params;
  const log = params.log ?? ((msg: string) => console.log(msg));

  if (transcriptPath) {
    await fs.rm(transcriptPath, { force: true });
  }

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];

  await appendTranscript(transcriptPath, { type: "init", model: llm.model, messages });
  if (onEvent) {
    await onEvent({
      step: 0,
      type: AgentSessionEventType.PROMPT,
      payload: { systemPrompt, userPrompt },
    });
  }

  const usage: TokenUsage = {
    promptTokens: 0,
    cachedTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
  };

  let consecutiveNoToolTurns = 0;

  for (let step = 1; step <= maxSteps; step += 1) {
    const llmStartedAt = Date.now();
    const completion = await llm.complete({
      messages,
      tools: AGENT_TOOLS,
    });
    const llmDurationMs = Date.now() - llmStartedAt;

    let stepUsage: StepTokenUsage | null = null;
    if (completion.usage) {
      stepUsage = {
        promptTokens: completion.usage.prompt_tokens ?? 0,
        cachedTokens: completion.usage.prompt_tokens_details?.cached_tokens ?? 0,
        completionTokens: completion.usage.completion_tokens ?? 0,
        reasoningTokens: completion.usage.completion_tokens_details?.reasoning_tokens ?? 0,
        totalTokens: completion.usage.total_tokens ?? 0,
      };
      usage.promptTokens += stepUsage.promptTokens;
      usage.cachedTokens += stepUsage.cachedTokens;
      usage.completionTokens += stepUsage.completionTokens;
      usage.reasoningTokens += stepUsage.reasoningTokens;
      usage.totalTokens += stepUsage.totalTokens;
    }

    const choice = completion.choices[0];
    if (!choice?.message) {
      return {
        outcome: "failed",
        reason: "Model returned an empty response with no message.",
        steps: step,
        usage,
      };
    }

    const assistantMessage = choice.message;
    messages.push({
      role: "assistant",
      content: assistantMessage.content ?? null,
      tool_calls: assistantMessage.tool_calls,
    });

    await appendTranscript(transcriptPath, {
      type: "assistant",
      step,
      finishReason: choice.finish_reason,
      usage: completion.usage ?? null,
      durationMs: llmDurationMs,
      message: assistantMessage,
    });

    const toolCalls = assistantMessage.tool_calls ?? [];
    const functionToolCalls = toolCalls.flatMap((tc) =>
      tc.type === "function"
        ? [{ id: tc.id, name: tc.function.name, arguments: tc.function.arguments ?? "{}" }]
        : [],
    );

    if (onEvent) {
      await onEvent({
        step,
        type: AgentSessionEventType.ASSISTANT,
        durationMs: llmDurationMs,
        payload: {
          content: assistantMessage.content ?? null,
          finishReason: choice.finish_reason ?? null,
          toolCalls: functionToolCalls,
          usage: stepUsage,
        },
      });
    }

    if (toolCalls.length === 0) {
      consecutiveNoToolTurns += 1;
      const preview = (assistantMessage.content ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
      log(`[step ${step}/${maxSteps}] assistant (no tool call): ${preview || "(empty)"}`);

      if (consecutiveNoToolTurns >= 3) {
        return {
          outcome: "failed",
          reason:
            assistantMessage.content?.trim() ||
            "Agent stopped calling tools without calling finish or fail.",
          steps: step,
          usage,
        };
      }

      const nudgeMessage =
        "Continue using tools to inspect/edit/verify the repository, or call `finish` (once your edits are in the working tree) or `fail` if you cannot proceed.";
      const nudge: ChatCompletionMessageParam = {
        role: "user",
        content: nudgeMessage,
      };
      messages.push(nudge);
      await appendTranscript(transcriptPath, { type: "nudge", step, message: nudge });
      if (onEvent) {
        await onEvent({
          step,
          type: AgentSessionEventType.NUDGE,
          payload: { message: nudgeMessage },
        });
      }
      continue;
    }

    consecutiveNoToolTurns = 0;

    for (const toolCall of toolCalls) {
      if (toolCall.type !== "function") {
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: "Error: unsupported tool call type.",
        });
        continue;
      }

      const fnName = toolCall.function.name;
      const fnArgs = toolCall.function.arguments ?? "{}";
      const summary = summarizeToolArgs(fnArgs);
      log(`[step ${step}/${maxSteps}] ${fnName}${summary ? ` ${summary}` : ""}`);

      const toolStartedAt = Date.now();
      const result = await dispatchToolCall(fnName, fnArgs, workspace);
      const toolDurationMs = Date.now() - toolStartedAt;

      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: result.output,
      });

      await appendTranscript(transcriptPath, {
        type: "tool",
        step,
        toolCallId: toolCall.id,
        name: fnName,
        arguments: fnArgs,
        durationMs: toolDurationMs,
        result,
      });

      if (onEvent) {
        await onEvent({
          step,
          type: AgentSessionEventType.TOOL_CALL,
          durationMs: toolDurationMs,
          payload: {
            toolCallId: toolCall.id,
            name: fnName,
            arguments: fnArgs,
            parsedArgs: parseArgsObject(fnArgs),
            resultKind: result.kind,
            output: result.output,
            isError: isToolOutputError(fnName, result.output),
            ...(result.kind === "finish"
              ? {
                  commitTitle: result.commitTitle,
                  commitBody: result.commitBody,
                  summary: result.summary,
                }
              : {}),
            ...(result.kind === "fail" ? { reason: result.reason } : {}),
          },
        });
      }

      if (result.kind === "finish") {
        return {
          outcome: "finished",
          commitTitle: result.commitTitle,
          commitBody: result.commitBody,
          summary: result.summary,
          steps: step,
          usage,
        };
      }

      if (result.kind === "fail") {
        return {
          outcome: "failed",
          reason: result.reason,
          steps: step,
          usage,
        };
      }
    }
  }

  return {
    outcome: "max_steps",
    steps: maxSteps,
    usage,
  };
}
