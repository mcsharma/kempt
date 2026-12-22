import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";
import { normalizePrivateKey } from "@/lib/github-app";

let envLoaded = false;

/** Loads `.env.local` (preferred) and `.env` into `process.env` once for standalone CLI runs. */
export function loadDotEnv() {
  if (envLoaded) {
    return;
  }
  envLoaded = true;
  const cwd = process.cwd();
  dotenv.config({ path: path.join(cwd, ".env.local"), quiet: true });
  dotenv.config({ path: path.join(cwd, ".env"), quiet: true });
}

export const REASONING_EFFORTS = ["minimal", "low", "medium", "high", "max"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
});

const agentEnvSchema = databaseEnvSchema.extend({
  LLM_API_KEY: z.string().min(1, "LLM_API_KEY is required (Meta API key for Muse Ember 1.1)"),
  LLM_BASE_URL: z.string().url().default("https://api.meta.ai/v1"),
  LLM_MODEL: z.string().min(1).default("muse-ember-1.1"),
  LLM_REASONING_EFFORT: z.enum(REASONING_EFFORTS).optional(),
  GITHUB_APP_ID: z.string().min(1).optional(),
  GITHUB_PRIVATE_KEY: z
    .string()
    .min(1)
    .transform((key) => normalizePrivateKey(key))
    .optional(),
});

export type AgentEnv = z.infer<typeof agentEnvSchema>;

export function loadDatabaseEnv() {
  loadDotEnv();
  const parsed = databaseEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment variables: ${missing}`);
  }
  return parsed.data;
}

export function loadAgentEnv(): AgentEnv {
  loadDotEnv();
  const raw = {
    DATABASE_URL: process.env.DATABASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY || process.env.META_API_KEY,
    LLM_BASE_URL: process.env.LLM_BASE_URL || undefined,
    LLM_MODEL: process.env.LLM_MODEL || undefined,
    LLM_REASONING_EFFORT: process.env.LLM_REASONING_EFFORT || undefined,
    GITHUB_APP_ID: process.env.GITHUB_APP_ID || undefined,
    GITHUB_PRIVATE_KEY: process.env.GITHUB_PRIVATE_KEY || undefined,
  };
  const parsed = agentEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid or missing agent environment variables: ${details}`);
  }
  return parsed.data;
}
