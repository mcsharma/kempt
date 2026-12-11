"use server";

import { revalidatePath } from "next/cache";
import { refreshInstallations } from "@/lib/github";
import { requireUser } from "@/lib/session";

export async function refreshRepositories(): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  try {
    await refreshInstallations(user.id);
  } catch (error) {
    console.error("Refreshing repositories failed", error);
    return { ok: false, error: "Couldn't sync with GitHub. Try signing out and in again." };
  }
  revalidatePath("/repositories");
  return { ok: true };
}
