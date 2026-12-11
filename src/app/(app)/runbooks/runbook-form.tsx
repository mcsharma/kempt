"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "./markdown";
import type { RunbookFormState } from "./actions";

type Action = (prev: RunbookFormState, formData: FormData) => Promise<RunbookFormState>;

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

const editorBox =
  "min-h-105 flex-1 rounded-lg border bg-zinc-50 p-3.5 font-mono text-xs leading-[17px] text-zinc-700";

export function RunbookForm({
  heading,
  action,
  initial,
  submitLabel,
  secondaryAction,
}: {
  heading: string;
  action: Action;
  initial: { title: string; slug: string; contentMd: string };
  submitLabel: string;
  /** Rendered before the submit button, e.g. a delete button. */
  secondaryAction?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(
    async (prev: RunbookFormState, formData: FormData) => {
      const next = await action(prev, formData);
      // Toast here rather than in an effect: a save that renames the runbook remounts this form.
      if (next.savedAt) toast.success("Runbook saved");
      return next;
    },
    {},
  );
  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  // New runbooks derive the slug from the title until the slug is edited by hand.
  const [slugTouched, setSlugTouched] = useState(initial.slug !== "");
  const [content, setContent] = useState(initial.contentMd);

  return (
    <form action={formAction} className="flex flex-1 flex-col">
      <Card className="flex-1 gap-0 rounded-lg py-0 shadow-none ring-border lg:min-h-[642px]">
        <CardHeader className="flex h-[57px] items-center gap-2 border-b px-4 [.border-b]:pb-0">
          <CardTitle className="flex-1 text-[15px] leading-[21px] font-semibold">
            {heading}
          </CardTitle>
          <CardAction className="flex items-center gap-2 self-center">
            {secondaryAction}
            <Button type="submit" disabled={pending} className="px-3 text-[13px] font-semibold">
              {pending ? "Saving…" : submitLabel}
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col gap-3.5 p-4">
          {state.error && (
            <Alert variant="destructive">
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Title" htmlFor="title" error={state.fieldErrors?.title}>
              <Input
                id="title"
                name="title"
                value={title}
                placeholder="Remove deprecated logger calls"
                className="h-9 px-2.5 text-[13px] md:text-[13px]"
                aria-invalid={Boolean(state.fieldErrors?.title)}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
              />
            </Field>
            <Field
              label="Slug"
              htmlFor="slug"
              error={state.fieldErrors?.slug}
              hint="Use cases refer to the runbook by this name."
            >
              <Input
                id="slug"
                name="slug"
                value={slug}
                placeholder="remove-deprecated-logger"
                className="h-9 px-2.5 font-mono text-xs md:text-xs"
                aria-invalid={Boolean(state.fieldErrors?.slug)}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
              />
            </Field>
          </div>

          <Tabs defaultValue="edit" className="flex-1 gap-3.5">
            <div className="flex items-center gap-2">
              <TabsList>
                <TabsTrigger value="edit" className="px-2.5 text-xs data-active:font-semibold">
                  Edit
                </TabsTrigger>
                <TabsTrigger value="preview" className="px-2.5 text-xs data-active:font-semibold">
                  Preview
                </TabsTrigger>
              </TabsList>
              <span className="ml-auto font-mono text-[11px] text-muted-foreground">Markdown</span>
            </div>

            {/* Kept mounted so the textarea is submitted from either tab. */}
            <TabsContent value="edit" keepMounted className="flex flex-col data-hidden:hidden">
              <Textarea
                id="contentMd"
                name="contentMd"
                aria-label="Runbook instructions"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className={`${editorBox} md:text-xs`}
                aria-invalid={Boolean(state.fieldErrors?.contentMd)}
              />
            </TabsContent>
            <TabsContent value="preview" className="flex flex-col">
              <div className={`${editorBox} bg-background font-sans`}>
                {content.trim() ? (
                  <Markdown>{content}</Markdown>
                ) : (
                  <p className="text-muted-foreground">Nothing to preview.</p>
                )}
              </div>
            </TabsContent>
          </Tabs>
          {state.fieldErrors?.contentMd && (
            <p className="text-xs text-destructive">{state.fieldErrors.contentMd}</p>
          )}
        </CardContent>
      </Card>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs font-semibold">
        {label}
      </Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : (
        hint && <p className="text-[11px] text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}
