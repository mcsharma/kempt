import { Label } from "@/components/ui/label";

/** A labelled form control with an error, or else a hint, underneath. */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  /** The control's id. Omit for groups (radios, toggles) that aren't a single labelable control. */
  htmlFor?: string;
  error?: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      {htmlFor ? (
        <Label htmlFor={htmlFor} className="text-xs font-semibold">
          {label}
        </Label>
      ) : (
        <p className="text-xs font-semibold">{label}</p>
      )}
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : (
        hint && <p className="text-[11px] text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}
