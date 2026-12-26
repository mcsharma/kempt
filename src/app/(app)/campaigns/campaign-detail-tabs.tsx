"use client";

import { useState } from "react";
import { Clock, FolderGit2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { describeScheduleCompact } from "./campaign-config";
import { ChangeRequestsView } from "./change-requests-view";
import type { CampaignChangeRequestItem } from "./form-data";

export type CampaignTab = "change-requests" | "config";

export function CampaignDetailTabs({
  campaignId,
  name,
  repositoryLabel,
  scheduleDays,
  scheduleHour,
  timezone,
  initialTab,
  initialChangeRequestId,
  initialSessionId,
  changeRequests,
  configContent,
}: {
  campaignId: string;
  name: string;
  repositoryLabel: string;
  scheduleDays: number[];
  scheduleHour: number | null;
  timezone: string | null;
  initialTab: CampaignTab;
  initialChangeRequestId: string | null;
  initialSessionId: string | null;
  changeRequests: CampaignChangeRequestItem[];
  configContent: React.ReactNode;
}) {
  const [tab, setTab] = useState<CampaignTab>(initialTab);
  const [selectedCrId, setSelectedCrId] = useState<string | null>(initialChangeRequestId);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId);

  const isScheduled = scheduleDays.length > 0 && scheduleHour !== null;
  const scheduleSummary = describeScheduleCompact(scheduleDays, scheduleHour, timezone);

  function syncUrl(nextTab: CampaignTab, nextCrId: string | null, nextSessionId: string | null) {
    const url = new URL(window.location.href);
    if (nextTab === "config") {
      url.searchParams.set("tab", "config");
      url.searchParams.delete("cr");
      url.searchParams.delete("session");
    } else {
      url.searchParams.delete("tab");
      if (nextCrId) {
        url.searchParams.set("cr", nextCrId);
        if (nextSessionId) {
          url.searchParams.set("session", nextSessionId);
        } else {
          url.searchParams.delete("session");
        }
      } else {
        url.searchParams.delete("cr");
        url.searchParams.delete("session");
      }
    }
    window.history.replaceState(null, "", url.toString());
  }

  function handleTabChange(nextTab: CampaignTab) {
    setTab(nextTab);
    syncUrl(
      nextTab,
      nextTab === "change-requests" ? selectedCrId : null,
      nextTab === "change-requests" ? selectedSessionId : null,
    );
  }

  function handleSelectChangeRequest(nextId: string | null) {
    setSelectedCrId(nextId);
    setSelectedSessionId(null);
    syncUrl("change-requests", nextId, null);
  }

  function handleSelectSession(nextSessionId: string | null) {
    setSelectedSessionId(nextSessionId);
    syncUrl("change-requests", selectedCrId, nextSessionId);
  }

  return (
    <div className="-m-4 flex min-h-[calc(100%+2rem)] flex-col bg-[#FAFAFB] md:-m-8 md:min-h-[calc(100%+4rem)]">
      {/* White campaign header */}
      <header className="bg-white px-5 pt-6 pb-5 md:px-8">
        <div className="flex flex-col gap-[5px]">
          <p className="text-[10px] leading-[14px] font-semibold tracking-[0.08em] text-[#60606C] uppercase">
            Campaign details
          </p>
          <h1 className="text-[30px] leading-[42px] font-bold tracking-[-0.03em] text-[#18181B]">
            {name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-[#60606C]">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs leading-[17px]">
              <FolderGit2 className="size-[15px] text-[#60606C]" strokeWidth={1.6} />
              {repositoryLabel}
            </span>
            {isScheduled ? (
              <>
                <span aria-hidden="true" className="text-[13px] text-[#60606C]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs leading-[17px]">
                  <Clock className="size-[15px] text-[#60606C]" strokeWidth={1.6} />
                  {scheduleSummary}
                </span>
                <span className="inline-flex items-center rounded-[5px] bg-[#ECFDF3] px-[7px] py-[3px] text-[11px] leading-4 font-semibold text-[#166534]">
                  Scheduled
                </span>
              </>
            ) : (
              <span className="inline-flex items-center rounded-[5px] bg-[#F1F1F4] px-[7px] py-[3px] text-[11px] leading-4 font-semibold text-[#60606C]">
                Manual only
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Top horizontal underline tabs */}
      <div className="border-b border-[#E4E4E7] bg-white px-5 md:px-8">
        <nav aria-label="Campaign sections" className="flex items-start gap-6">
          <TopTabButton
            active={tab === "change-requests"}
            onClick={() => handleTabChange("change-requests")}
          >
            Change requests
          </TopTabButton>
          <TopTabButton active={tab === "config"} onClick={() => handleTabChange("config")}>
            Configuration
          </TopTabButton>
        </nav>
      </div>

      {/* Lower #FAFAFB tab workspace */}
      <div className="flex-1 px-5 py-6 md:px-8">
        {tab === "change-requests" ? (
          <ChangeRequestsView
            campaignId={campaignId}
            changeRequests={changeRequests}
            selectedId={selectedCrId}
            selectedSessionId={selectedSessionId}
            onSelect={handleSelectChangeRequest}
            onSelectSession={handleSelectSession}
            onViewConfiguration={() => handleTabChange("config")}
          />
        ) : (
          configContent
        )}
      </div>
    </div>
  );
}

function TopTabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "relative py-[11px] text-[13px] leading-[18px] font-semibold transition-colors focus-visible:outline-none",
        active ? "text-[#4338CA]" : "text-[#60606C] hover:text-[#18181B]",
      )}
    >
      {children}
      <span
        className={cn(
          "absolute right-0 bottom-0 left-0 h-[2px] transition-colors",
          active ? "bg-[#4F46E5]" : "bg-transparent",
        )}
      />
    </button>
  );
}
