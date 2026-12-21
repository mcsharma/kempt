import Image from "next/image";
import { cn } from "@/lib/utils";

/** The Kempt mark (white bolt on an indigo tile) and wordmark, as in the Figma file. */
export function KemptLogo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary">
        <Image src="/kempt-mark.svg" alt="" width={21} height={21} />
      </span>
      <span className="text-[17px] leading-[23px] font-bold text-foreground">Kempt</span>
    </span>
  );
}
