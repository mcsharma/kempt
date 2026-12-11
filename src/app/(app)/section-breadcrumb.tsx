"use client";

import { usePathname } from "next/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { isActive, navLinks } from "./nav-links";

/** "Workspace / <section>". Reads the current path, so render it inside <Suspense>. */
export function SectionBreadcrumb() {
  const pathname = usePathname();
  const section = navLinks.find(({ href }) => isActive(pathname, href));

  return (
    <Breadcrumb>
      <BreadcrumbList className="gap-2 text-xs">
        <BreadcrumbItem>Workspace</BreadcrumbItem>
        {section && (
          <>
            <BreadcrumbSeparator className="text-zinc-400">/</BreadcrumbSeparator>
            <BreadcrumbItem>
              <BreadcrumbPage className="font-medium text-zinc-800">{section.label}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
