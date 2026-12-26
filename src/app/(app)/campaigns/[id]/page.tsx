import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/session";
import { deleteCampaign, updateCampaign } from "../actions";
import { CampaignDetailTabs, type CampaignTab } from "../campaign-detail-tabs";
import { CampaignForm } from "../campaign-form";
import { getCampaignForEdit, listCampaignChangeRequests, listRunbookOptions } from "../form-data";

export const metadata: Metadata = { title: "Campaign" };

export default function CampaignDetailPage({ params, searchParams }: PageProps<"/campaigns/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[720px] w-full" />}>
      <CampaignDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function firstString(value: string | string[] | undefined): string | null {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && value.length > 0) {
    return value[0] ?? null;
  }
  return null;
}

async function CampaignDetail({
  params,
  searchParams,
}: Pick<PageProps<"/campaigns/[id]">, "params" | "searchParams">) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, requireUser()]);
  const [campaign, runbooks, changeRequests] = await Promise.all([
    getCampaignForEdit(id, user.id),
    listRunbookOptions(user.id),
    listCampaignChangeRequests(id, user.id),
  ]);
  if (!campaign) {
    notFound();
  }

  const rawTab = firstString(query.tab);
  const rawCr = firstString(query.cr);
  const rawSession = firstString(query.session);
  const initialTab: CampaignTab =
    rawTab === "config" || rawTab === "configuration" ? "config" : "change-requests";
  const matchedCr = rawCr ? (changeRequests.find((cr) => cr.id === rawCr) ?? null) : null;
  const initialChangeRequestId = matchedCr ? matchedCr.id : null;
  const initialSessionId =
    matchedCr && rawSession && matchedCr.sessions.some((s) => s.id === rawSession)
      ? rawSession
      : null;

  return (
    <CampaignDetailTabs
      campaignId={campaign.id}
      name={campaign.values.name}
      repositoryLabel={campaign.repository.label}
      scheduleDays={campaign.values.scheduleDays}
      scheduleHour={campaign.values.scheduleHour}
      timezone={campaign.values.timezone}
      initialTab={initialTab}
      initialChangeRequestId={initialChangeRequestId}
      initialSessionId={initialSessionId}
      changeRequests={changeRequests}
      configContent={
        <CampaignForm
          embedded
          // Remount after a save so the form shows the stored (normalized) values.
          key={`${campaign.id}:${campaign.updatedAt.getTime()}`}
          heading={campaign.values.name}
          repositoryLabel={campaign.repository.label}
          action={updateCampaign.bind(null, campaign.id)}
          archiveAction={deleteCampaign.bind(null, campaign.id)}
          initial={campaign.values}
          // Fixed after creation: the only option is the current one, shown read-only.
          repositories={[campaign.repository]}
          runbooks={runbooks}
          submitLabel="Save changes"
          warning={campaign.accessProblem}
        />
      }
    />
  );
}
