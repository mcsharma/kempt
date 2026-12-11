import { NextResponse, type NextRequest } from "next/server";
import { connectInstallation, InstallationAccessError } from "@/lib/github";
import { getSession } from "@/lib/session";

/**
 * The GitHub App's Setup URL. GitHub redirects here after the app is
 * installed or its repository selection changes:
 *   /github/setup?installation_id=123&setup_action=install|update|request
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const back = (params: Record<string, string>) => {
    const target = new URL("/repositories", url);
    for (const [k, v] of Object.entries(params)) target.searchParams.set(k, v);
    return NextResponse.redirect(target);
  };

  const session = await getSession();
  if (!session) {
    // Sign in, then come back here to finish connecting.
    const signIn = new URL("/sign-in", url);
    signIn.searchParams.set("next", `${url.pathname}${url.search}`);
    return NextResponse.redirect(signIn);
  }

  // An org member without admin rights asked an owner to approve the install.
  if (url.searchParams.get("setup_action") === "request") {
    return back({ notice: "install_requested" });
  }

  const installationId = Number(url.searchParams.get("installation_id"));
  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    return back({ error: "missing_installation" });
  }

  try {
    await connectInstallation(installationId, session.user.id);
  } catch (error) {
    if (error instanceof InstallationAccessError) {
      return back({ error: "installation_not_found" });
    }
    console.error("GitHub setup failed", error);
    return back({ error: "github_sync_failed" });
  }

  return back({ notice: "connected" });
}
