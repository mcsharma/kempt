"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { refreshRepositories } from "./actions";

export function RefreshButton() {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await refreshRepositories();
          if (result.ok) toast.success("Repositories synced from GitHub");
          else toast.error(result.error);
        })
      }
    >
      <RefreshCw className={cn(pending && "animate-spin")} />
      Refresh
    </Button>
  );
}
