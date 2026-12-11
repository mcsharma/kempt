import { Suspense, type CSSProperties } from "react";
import Link from "next/link";
import { RacerLogo } from "@/components/racer-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { NavLinks, NavList } from "./nav-links";
import { SectionBreadcrumb } from "./section-breadcrumb";
import { UserMenu } from "./user-menu";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider style={{ "--sidebar-width": "14rem" } as CSSProperties}>
      <Sidebar>
        <SidebarHeader className="h-16 justify-center px-[22px]">
          <Link href="/repositories" className="w-fit">
            <RacerLogo />
          </Link>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup className="px-3.5 pt-[15px]">
            <SidebarGroupLabel className="h-auto px-0 pb-[5px] text-[10px] font-semibold text-muted-foreground uppercase">
              Workspace
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <Suspense fallback={<NavList />}>
                <NavLinks />
              </Suspense>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>

      <SidebarInset className="min-w-0">
        <header className="flex h-16 shrink-0 items-center gap-2.5 border-b px-4 md:px-8">
          <SidebarTrigger className="-ml-2 md:hidden" />
          <div className="min-w-0 flex-1">
            <Suspense>
              <SectionBreadcrumb />
            </Suspense>
          </div>
          <Suspense fallback={<Skeleton className="h-7 w-32" />}>
            <UserMenu />
          </Suspense>
        </header>
        <div className="flex-1 p-4 md:p-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
