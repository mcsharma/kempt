import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { z } from "zod";
import { getWorkingTreeStatus } from "./git";
import type { Workspace } from "./workspace";

export const AGENT_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Read a file from the repository with 1-based line numbers. Returns up to 400 lines per call.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path relative to the repository root." },
          start_line: { type: "integer", description: "1-based start line (inclusive)." },
          end_line: { type: "integer", description: "1-based end line (inclusive)." },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description:
        "Replace an exact, unique substring in an existing file. Include enough surrounding lines so old_string matches exactly once.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path relative to the repository root." },
          old_string: { type: "string", description: "Exact existing text to replace." },
          new_string: { type: "string", description: "Replacement text." },
        },
        required: ["path", "old_string", "new_string"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create a new file or overwrite an entire file with the provided content.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Path relative to the repository root." },
          content: { type: "string", description: "Complete file content." },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List tracked and non-ignored files in the repository or a subdirectory.",
      parameters: {
        type: "object",
        properties: {
          dir: { type: "string", description: "Subdirectory relative to repo root (default '.')." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Search repository files using an extended regex pattern (via git grep).",
      parameters: {
        type: "object",
        properties: {
          pattern: { type: "string", description: "Extended regular expression to search for." },
          path: {
            type: "string",
            description: "Optional subdirectory or file path to restrict the search.",
          },
        },
        required: ["pattern"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Run a shell command in the repository root (e.g. linter, typechecker, tests, git diff). Do not run git commit or git push.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "Shell command to run." },
          timeout_seconds: {
            type: "integer",
            description: "Optional timeout in seconds (default 60, max 180).",
          },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "finish",
      description:
        "Signal that all edits are complete and verified in the working tree so the harness can create the commit.",
      parameters: {
        type: "object",
        properties: {
          commit_title: {
            type: "string",
            description: "Concise imperative git commit title (<= 72 characters).",
          },
          commit_body: {
            type: "string",
            description: "Optional commit body explaining why and what changed.",
          },
          summary: {
            type: "string",
            description: "Short human-readable summary of changes and verification performed.",
          },
        },
        required: ["commit_title", "summary"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fail",
      description:
        "Signal that the change request cannot be completed (e.g. already fixed, blocked, or ambiguous).",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", description: "Clear explanation of why the task failed." },
        },
        required: ["reason"],
      },
    },
  },
];

const readFileArgs = z.object({
  path: z.string().min(1),
  start_line: z.number().int().positive().optional(),
  end_line: z.number().int().positive().optional(),
});

const editFileArgs = z.object({
  path: z.string().min(1),
  old_string: z.string().min(1),
  new_string: z.string(),
});

const writeFileArgs = z.object({
  path: z.string().min(1),
  content: z.string(),
});

const listFilesArgs = z.object({
  dir: z.string().optional(),
});

const searchFilesArgs = z.object({
  pattern: z.string().min(1),
  path: z.string().optional(),
});

const runCommandArgs = z.object({
  command: z.string().min(1),
  timeout_seconds: z.number().int().positive().optional(),
});

const finishArgs = z.object({
  commit_title: z.string().trim().min(1),
  commit_body: z.string().optional(),
  summary: z.string().trim().min(1),
});

const failArgs = z.object({
  reason: z.string().trim().min(1),
});

export type ToolDispatchResult =
  | { kind: "continue"; output: string }
  | { kind: "finish"; output: string; commitTitle: string; commitBody?: string; summary: string }
  | { kind: "fail"; output: string; reason: string };

function parseJsonArgs(raw: string): unknown {
  try {
    return raw.trim() === "" ? {} : JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON arguments: ${raw}`);
  }
}

export async function dispatchToolCall(
  name: string,
  rawArgs: string,
  workspace: Workspace,
): Promise<ToolDispatchResult> {
  try {
    const parsedJson = parseJsonArgs(rawArgs);

    switch (name) {
      case "read_file": {
        const args = readFileArgs.parse(parsedJson);
        const output = await workspace.readFile(args.path, {
          startLine: args.start_line,
          endLine: args.end_line,
        });
        return { kind: "continue", output };
      }
      case "edit_file": {
        const args = editFileArgs.parse(parsedJson);
        const output = await workspace.editFile(args.path, args.old_string, args.new_string);
        return { kind: "continue", output };
      }
      case "write_file": {
        const args = writeFileArgs.parse(parsedJson);
        const output = await workspace.writeFile(args.path, args.content);
        return { kind: "continue", output };
      }
      case "list_files": {
        const args = listFilesArgs.parse(parsedJson);
        const output = await workspace.listFiles(args.dir);
        return { kind: "continue", output };
      }
      case "search_files": {
        const args = searchFilesArgs.parse(parsedJson);
        const output = await workspace.searchFiles(args.pattern, args.path);
        return { kind: "continue", output };
      }
      case "run_command": {
        const args = runCommandArgs.parse(parsedJson);
        const result = await workspace.runCommand(args.command, {
          timeoutMs: args.timeout_seconds ? args.timeout_seconds * 1_000 : undefined,
        });
        const parts = [`exit_code: ${result.exitCode}`];
        if (result.timedOut) {
          parts.push("timed_out: true");
        }
        if (result.stdout) {
          parts.push(`stdout:\n${result.stdout}`);
        }
        if (result.stderr) {
          parts.push(`stderr:\n${result.stderr}`);
        }
        if (!result.stdout && !result.stderr) {
          parts.push("(no output)");
        }
        return { kind: "continue", output: parts.join("\n") };
      }
      case "finish": {
        const args = finishArgs.parse(parsedJson);
        const status = await getWorkingTreeStatus(workspace.rootDir);
        if (!status.hasChanges) {
          return {
            kind: "continue",
            output:
              "Error: working tree has no modified or untracked files. Apply the required edits before calling `finish`, or call `fail` if no changes can be made.",
          };
        }
        return {
          kind: "finish",
          output: "Accepted. Proceeding to commit changes.",
          commitTitle: args.commit_title,
          commitBody: args.commit_body,
          summary: args.summary,
        };
      }
      case "fail": {
        const args = failArgs.parse(parsedJson);
        return {
          kind: "fail",
          output: "Recorded failure.",
          reason: args.reason,
        };
      }
      default: {
        return { kind: "continue", output: `Error: unknown tool "${name}".` };
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: "continue", output: `Error: ${message}` };
  }
}
