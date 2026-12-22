/** Accept real newlines (.env.local) or escaped `\n` (hosting dashboards). */
export function normalizePrivateKey(key: string) {
  return key.replace(/\\n/g, "\n");
}

/**
 * Mints a short-lived GitHub App installation access token scoped strictly to one repository.
 * Uses a dynamic `import("octokit")` because `octokit` v5 is ESM-only while standalone `tsx`
 * runs `.ts` files in CJS mode when `package.json` omits `"type": "module"`.
 */
export async function mintRepoAccessToken(params: {
  appId: string;
  privateKey: string;
  githubInstallationId: bigint;
  githubRepoId: bigint;
}): Promise<string> {
  const { App } = await import("octokit");
  const app = new App({
    appId: params.appId,
    privateKey: normalizePrivateKey(params.privateKey),
  });
  const { data } = await app.octokit.request(
    "POST /app/installations/{installation_id}/access_tokens",
    {
      installation_id: Number(params.githubInstallationId),
      repository_ids: [Number(params.githubRepoId)],
    },
  );
  return data.token;
}
