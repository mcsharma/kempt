"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookText, FolderGit2, LayoutGrid } from "lucide-react";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export const navLinks = [
  { href: "/campaigns", label: "Campaigns", icon: LayoutGrid },
  { href: "/repositories", label: "Repositories", icon: FolderGit2 },
  { href: "/runbooks", label: "Runbooks", icon: BookText },
] as const;

export function isActive(pathname: string | undefined, href: string) {
  return pathname === href || Boolean(pathname?.startsWith(`${href}/`));
}

/** Reads the current path, so render it inside <Suspense> (fallback: <NavList />). */
export function NavLinks() {
  return <NavList pathname={usePathname()} />;
}

export function NavList({ pathname }: { pathname?: string }) {
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarMenu className="gap-[5px]">
      {navLinks.map(({ href, label, icon: Icon }) => (
        <SidebarMenuItem key={href}>
          <SidebarMenuButton
            isActive={isActive(pathname, href)}
            render={<Link href={href} onClick={() => setOpenMobile(false)} />}
            className="h-9 gap-2.5 px-2.5 text-[13px] font-medium data-active:font-semibold"
          >
            <Icon strokeWidth={1.5} />
            <span>{label}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}
