import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import type { SerializedAgentSessionDetail } from "@/lib/session-events";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/sessions/[id]">,
): Promise<NextResponse<SerializedAgentSessionDetail | { error: string }>> {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const agentSession = await prisma.agentSession.findFirst({
    where: { id, userId: session.user.id },
    select: {
      id: true,
      changeRequestId: true,
      attempt: true,
      model: true,
      status: true,
      branchName: true,
      baseCommitSha: true,
      diffPatch: true,
      summary: true,
      failureReason: true,
      steps: true,
      promptTokens: true,
      cachedTokens: true,
      completionTokens: true,
      reasoningTokens: true,
      totalTokens: true,
      startedAt: true,
      finishedAt: true,
      events: {
        select: {
          id: true,
          seq: true,
          step: true,
          type: true,
          payload: true,
          durationMs: true,
          createdAt: true,
        },
        orderBy: { seq: "asc" },
      },
    },
  });

  if (!agentSession) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: agentSession.id,
    changeRequestId: agentSession.changeRequestId,
    attempt: agentSession.attempt,
    model: agentSession.model,
    status: agentSession.status,
    branchName: agentSession.branchName,
    baseCommitSha: agentSession.baseCommitSha,
    diffPatch: agentSession.diffPatch,
    summary: agentSession.summary,
    failureReason: agentSession.failureReason,
    steps: agentSession.steps,
    promptTokens: agentSession.promptTokens,
    cachedTokens: agentSession.cachedTokens,
    completionTokens: agentSession.completionTokens,
    reasoningTokens: agentSession.reasoningTokens,
    totalTokens: agentSession.totalTokens,
    startedAt: agentSession.startedAt.toISOString(),
    finishedAt: agentSession.finishedAt ? agentSession.finishedAt.toISOString() : null,
    events: agentSession.events.map((ev) => ({
      id: ev.id,
      seq: ev.seq,
      step: ev.step,
      type: ev.type,
      payload: ev.payload,
      durationMs: ev.durationMs,
      createdAt: ev.createdAt.toISOString(),
    })),
  });
}
