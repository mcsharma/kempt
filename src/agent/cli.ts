import { parseArgs } from "node:util";
import { runChangeRequestAgent } from "./runner";

const USAGE = `Usage:
  pnpm agent --change-request=<ID> [options]

Options:
  --change-request <id>  ChangeRequest ID to execute (required)
  --local-repo <path>    Clone from a local git repo instead of GitHub
  --workdir <path>       Custom working directory (default: .kempt-work/<id>)
  --max-steps <n>        Maximum agent turns (default: 35)
  --cleanup              Delete the working directory after finishing
  -h, --help             Show this help message`;

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      "change-request": { type: "string" },
      "local-repo": { type: "string" },
      workdir: { type: "string" },
      "max-steps": { type: "string" },
      cleanup: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.help) {
    console.log(USAGE);
    return;
  }

  const changeRequestId = values["change-request"]?.trim();
  if (!changeRequestId) {
    console.error("Error: --change-request=<ID> is required.\n");
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  let maxSteps: number | undefined;
  if (values["max-steps"] !== undefined) {
    const parsed = Number.parseInt(values["max-steps"], 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      console.error(
        `Error: --max-steps must be a positive integer (got "${values["max-steps"]}").`,
      );
      process.exitCode = 1;
      return;
    }
    maxSteps = parsed;
  }

  const result = await runChangeRequestAgent({
    changeRequestId,
    localRepoPath: values["local-repo"],
    workdir: values.workdir,
    maxSteps,
    cleanup: values.cleanup,
  });

  const appUrl = (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
  const sessionUrl = `${appUrl}/campaigns/${result.campaignId}?tab=change-requests&cr=${result.changeRequestId}&session=${result.sessionId}`;

  console.log("");
  if (result.outcome === "committed") {
    console.log("Change request committed successfully.");
    console.log(`  Repository:  ${result.repositoryFullName}`);
    console.log(`  Session:     Run #${result.attempt} (${result.sessionId})`);
    console.log(`  Branch:      ${result.branchName}`);
    console.log(`  Commit:      ${result.commitSha}`);
    console.log(`  Steps:       ${result.steps}`);
    console.log(
      `  Tokens:      ${result.usage.totalTokens} (in: ${result.usage.promptTokens}, cached: ${result.usage.cachedTokens}, out: ${result.usage.completionTokens}, reasoning: ${result.usage.reasoningTokens})`,
    );
    console.log(`  Summary:     ${result.summary}`);
    console.log(`  View in UI:  ${sessionUrl}`);
    console.log(`  Transcript:  ${result.transcriptPath}`);
    if (!values.cleanup) {
      console.log(`  Workspace:   ${result.workdir}`);
      console.log(`\nInspect with:\n  git -C "${result.workdir}" show`);
    }
    console.log(`\n${result.diffStat}`);
    return;
  }

  console.error(`Change request did not produce a commit (${result.outcome}).`);
  console.error(`  Session:     Run #${result.attempt} (${result.sessionId})`);
  console.error(`  Reason:      ${result.reason}`);
  console.error(`  Steps:       ${result.steps}`);
  console.error(
    `  Tokens:      ${result.usage.totalTokens} (in: ${result.usage.promptTokens}, cached: ${result.usage.cachedTokens}, out: ${result.usage.completionTokens}, reasoning: ${result.usage.reasoningTokens})`,
  );
  console.error(`  View in UI:  ${sessionUrl}`);
  console.error(`  Transcript:  ${result.transcriptPath}`);
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
