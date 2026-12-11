import { requireUser } from "@/lib/session";
import { UserMenuClient } from "./user-menu-client";

export async function UserMenu() {
  const user = await requireUser();
  return (
    <UserMenuClient name={user.name} login={user.githubLogin ?? null} image={user.image ?? null} />
  );
}
