import type { Metadata } from "next";
import { createRunbook } from "../actions";
import { RunbookForm } from "../runbook-form";
import { RUNBOOK_TEMPLATE } from "../runbook-template";

export const metadata: Metadata = { title: "New runbook" };

export default function NewRunbookPage() {
  return (
    <RunbookForm
      heading="New runbook"
      action={createRunbook}
      initial={{ title: "", slug: "", contentMd: RUNBOOK_TEMPLATE }}
      submitLabel="Create"
    />
  );
}
