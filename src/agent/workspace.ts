import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const MAX_READ_LINES = 400;
const MAX_OUTPUT_CHARS = 8_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 60_000;
const MAX_COMMAND_TIMEOUT_MS = 180_000;

/** Host secrets that must never leak into commands executed by the agent. */
const REDACTED_ENV_KEYS = new Set([
  "LLM_API_KEY",
  "META_API_KEY",
  "OPENAI_API_KEY",
  "OPENROUTER_API_KEY",
  "GITHUB_PRIVATE_KEY",
  "GITHUB_CLIENT_SECRET",
  "GITHUB_WEBHOOK_SECRET",
  "BETTER_AUTH_SECRET",
  "DATABASE_URL",
]);

export type CommandResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

/**
 * Execution environment interface for the coding agent.
 * v1 runs locally via LocalWorkspace; v2 can swap in an E2B sandbox implementation
 * without changing the agent loop, prompts, or tool schemas.
 */
export interface Workspace {
  readonly rootDir: string;
  readFile(relPath: string, range?: { startLine?: number; endLine?: number }): Promise<string>;
  editFile(relPath: string, oldString: string, newString: string): Promise<string>;
  writeFile(relPath: string, content: string): Promise<string>;
  listFiles(relDir?: string, maxEntries?: number): Promise<string>;
  searchFiles(pattern: string, relPath?: string, maxMatches?: number): Promise<string>;
  runCommand(command: string, opts?: { timeoutMs?: number }): Promise<CommandResult>;
}

function truncateTail(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  const omitted = text.length - maxChars;
  return `... [${omitted} chars truncated] ...\n${text.slice(-maxChars)}`;
}

function sanitizedCommandEnv(): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {
    ...process.env,
    CI: "true",
    GIT_TERMINAL_PROMPT: "0",
  };
  for (const key of REDACTED_ENV_KEYS) {
    delete clean[key];
  }
  return clean;
}

export class LocalWorkspace implements Workspace {
  readonly rootDir: string;
  private realRootPromise: Promise<string>;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    this.realRootPromise = fs.realpath(this.rootDir);
  }

  private async resolveSafePath(relPath: string, allowMissing: boolean): Promise<string> {
    if (!relPath || relPath.trim() === "") {
      throw new Error("Path must not be empty");
    }
    const normalized = relPath.replace(/^\/+/, "");
    const candidate = path.resolve(this.rootDir, normalized);
    const relative = path.relative(this.rootDir, candidate);

    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error(`Path escapes workspace root: ${relPath}`);
    }
    const firstSegment = relative.split(path.sep)[0];
    if (firstSegment === ".git") {
      throw new Error("Direct access to .git is not allowed");
    }

    const realRoot = await this.realRootPromise;
    try {
      const realTarget = await fs.realpath(candidate);
      const realRel = path.relative(realRoot, realTarget);
      if (realRel.startsWith("..") || path.isAbsolute(realRel)) {
        throw new Error(`Symlink escapes workspace root: ${relPath}`);
      }
      return realTarget;
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (allowMissing && err.code === "ENOENT") {
        // Verify the nearest existing ancestor stays inside realRoot.
        let cursor = path.dirname(candidate);
        while (cursor !== this.rootDir && cursor !== path.dirname(cursor)) {
          try {
            const realAncestor = await fs.realpath(cursor);
            const ancestorRel = path.relative(realRoot, realAncestor);
            if (ancestorRel.startsWith("..") || path.isAbsolute(ancestorRel)) {
              throw new Error(`Parent symlink escapes workspace root: ${relPath}`);
            }
            break;
          } catch (ancestorError) {
            const aErr = ancestorError as NodeJS.ErrnoException;
            if (aErr.code !== "ENOENT") {
              throw ancestorError;
            }
            cursor = path.dirname(cursor);
          }
        }
        return candidate;
      }
      throw error;
    }
  }

  async readFile(
    relPath: string,
    range?: { startLine?: number; endLine?: number },
  ): Promise<string> {
    const absPath = await this.resolveSafePath(relPath, false);
    const raw = await fs.readFile(absPath, "utf8");
    const lines = raw.split(/\r?\n/);
    const total = lines.length;

    const start = Math.max(1, Math.floor(range?.startLine ?? 1));
    const requestedEnd =
      range?.endLine !== undefined
        ? Math.min(total, Math.floor(range.endLine))
        : Math.min(total, start + MAX_READ_LINES - 1);
    const end = Math.min(requestedEnd, start + MAX_READ_LINES - 1);

    if (start > total) {
      return `File ${relPath} has only ${total} lines (requested startLine=${start}).`;
    }

    const slice = lines.slice(start - 1, end);
    const body = slice.map((line, idx) => `${start + idx}: ${line}`).join("\n");
    const header = `${relPath} (lines ${start}-${end} of ${total})`;
    return `${header}\n${body}`;
  }

  async editFile(relPath: string, oldString: string, newString: string): Promise<string> {
    if (!oldString) {
      throw new Error("old_string must not be empty");
    }
    const absPath = await this.resolveSafePath(relPath, false);
    const current = await fs.readFile(absPath, "utf8");

    const parts = current.split(oldString);
    const occurrences = parts.length - 1;
    if (occurrences === 0) {
      throw new Error(
        `old_string not found in ${relPath}. Re-read the file to match exact text and whitespace.`,
      );
    }
    if (occurrences > 1) {
      throw new Error(
        `old_string matched ${occurrences} times in ${relPath}. Include more surrounding lines so it matches uniquely.`,
      );
    }

    const updated = parts[0] + newString + parts[1];
    await fs.writeFile(absPath, updated, "utf8");
    return `Edited ${relPath} successfully.`;
  }

  async writeFile(relPath: string, content: string): Promise<string> {
    const absPath = await this.resolveSafePath(relPath, true);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content, "utf8");
    return `Wrote ${relPath} (${content.length} chars).`;
  }

  async listFiles(relDir = ".", maxEntries = 200): Promise<string> {
    const cleanDir = relDir.trim() === "" ? "." : relDir.trim();
    if (cleanDir !== ".") {
      await this.resolveSafePath(cleanDir, false);
    }
    const args = ["ls-files", "--cached", "--others", "--exclude-standard"];
    if (cleanDir !== ".") {
      args.push("--", cleanDir);
    }

    const { stdout } = await execFileAsync("git", args, {
      cwd: this.rootDir,
      maxBuffer: 4 * 1024 * 1024,
    });
    const files = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (files.length === 0) {
      return `No files found under ${cleanDir}.`;
    }
    const capped = files.slice(0, maxEntries);
    const suffix =
      files.length > maxEntries ? `\n... (${files.length - maxEntries} more files omitted)` : "";
    return `${capped.join("\n")}${suffix}`;
  }

  async searchFiles(pattern: string, relPath?: string, maxMatches = 80): Promise<string> {
    if (!pattern) {
      throw new Error("Search pattern must not be empty");
    }
    const args = ["grep", "-n", "-I", "--max-count", "20", "-E", "--", pattern];
    if (relPath && relPath.trim() !== "" && relPath.trim() !== ".") {
      await this.resolveSafePath(relPath.trim(), false);
      args.push(relPath.trim());
    }

    try {
      const { stdout } = await execFileAsync("git", args, {
        cwd: this.rootDir,
        maxBuffer: 4 * 1024 * 1024,
      });
      const lines = stdout
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter((line) => line.length > 0);

      const capped = lines.slice(0, maxMatches);
      const suffix =
        lines.length > maxMatches
          ? `\n... (${lines.length - maxMatches} more matches omitted)`
          : "";
      return truncateTail(`${capped.join("\n")}${suffix}`, MAX_OUTPUT_CHARS);
    } catch (error) {
      const err = error as { code?: number; stderr?: string };
      // `git grep` exits 1 when there are zero matches.
      if (err.code === 1) {
        return "No matches found.";
      }
      throw new Error(err.stderr?.trim() || "git grep failed");
    }
  }

  async runCommand(command: string, opts?: { timeoutMs?: number }): Promise<CommandResult> {
    const timeoutMs = Math.min(
      Math.max(1_000, opts?.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS),
      MAX_COMMAND_TIMEOUT_MS,
    );

    return new Promise<CommandResult>((resolve, reject) => {
      const child = spawn("sh", ["-c", command], {
        cwd: this.rootDir,
        env: sanitizedCommandEnv(),
        stdio: ["ignore", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";
      let timedOut = false;

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        if (stdout.length > MAX_OUTPUT_CHARS * 4) {
          stdout = stdout.slice(-MAX_OUTPUT_CHARS * 2);
        }
      });

      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
        if (stderr.length > MAX_OUTPUT_CHARS * 4) {
          stderr = stderr.slice(-MAX_OUTPUT_CHARS * 2);
        }
      });

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
        setTimeout(() => {
          child.kill("SIGKILL");
        }, 3_000).unref();
      }, timeoutMs);

      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });

      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({
          exitCode: code ?? (timedOut ? 124 : 1),
          stdout: truncateTail(stdout.trimEnd(), MAX_OUTPUT_CHARS),
          stderr: truncateTail(stderr.trimEnd(), MAX_OUTPUT_CHARS),
          timedOut,
        });
      });
    });
  }
}
