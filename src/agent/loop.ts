import fs from "node:fs/promises";
import path from "node:path";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import type { LlmClient } from "./llm";
import { AGENT_TOOLS, dispatchToolCall } from "./tools";
import type { Workspace } from "./workspace";

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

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

function summarizeToolArgs(rawArgs: string): string {
  try {
    const parsed = JSON.parse(rawArgs) as Record<string, unknown>;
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
  } catch {
    return "";
  }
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
  log?: LoopLogger;
}): Promise<AgentLoopResult> {
  const { llm, workspace, systemPrompt, userPrompt, maxSteps, transcriptPath } = params;
  const log = params.log ?? ((msg: string) => console.log(msg));

  if (transcriptPath) {
    await fs.rm(transcriptPath, { force: true });
  }

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];

  await appendTranscript(transcriptPath, { type: "init", model: llm.model, messages });

  const usage: TokenUsage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };

  let consecutiveNoToolTurns = 0;

  for (let step = 1; step <= maxSteps; step += 1) {
    const completion = await llm.complete({
      messages,
      tools: AGENT_TOOLS,
    });

    if (completion.usage) {
      usage.promptTokens += completion.usage.prompt_tokens ?? 0;
      usage.completionTokens += completion.usage.completion_tokens ?? 0;
      usage.totalTokens += completion.usage.total_tokens ?? 0;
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
      message: assistantMessage,
    });

    const toolCalls = assistantMessage.tool_calls ?? [];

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

      const nudge: ChatCompletionMessageParam = {
        role: "user",
        content:
          "Continue using tools to inspect/edit/verify the repository, or call `finish` (once your edits are in the working tree) or `fail` if you cannot proceed.",
      };
      messages.push(nudge);
      await appendTranscript(transcriptPath, { type: "nudge", step, message: nudge });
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

      const result = await dispatchToolCall(fnName, fnArgs, workspace);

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
        result,
      });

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
