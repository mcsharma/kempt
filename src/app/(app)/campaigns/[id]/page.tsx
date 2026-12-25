import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/session";
import { deleteCampaign, updateCampaign } from "../actions";
import { CampaignForm } from "../campaign-form";
import { getCampaignForEdit, listRunbookOptions } from "../form-data";

export const metadata: Metadata = { title: "Edit campaign" };

export default function EditCampaignPage({ params }: PageProps<"/campaigns/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[720px] w-full" />}>
      <CampaignEditor params={params} />
    </Suspense>
  );
}

async function CampaignEditor({ params }: Pick<PageProps<"/campaigns/[id]">, "params">) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const [campaign, runbooks] = await Promise.all([
    getCampaignForEdit(id, user.id),
    listRunbookOptions(user.id),
  ]);
  if (!campaign) {
    notFound();
  }

  return (
    <CampaignForm
      // Remount after a save so the form shows the stored (normalized) values.
      key={`${campaign.id}:${campaign.updatedAt.getTime()}`}
      heading={campaign.values.name}
      repositoryLabel={campaign.repository.label}
      action={updateCampaign.bind(null, campaign.id)}
      initial={campaign.values}
      // Fixed after creation: the only option is the current one, shown disabled.
      repositories={[campaign.repository]}
      runbooks={runbooks}
      submitLabel="Save"
      warning={campaign.accessProblem}
      secondaryAction={
        <DeleteButton
          title={campaign.values.name}
          noun="campaign"
          action={deleteCampaign.bind(null, campaign.id)}
          className="h-9"
        />
      }
    />
  );
}
