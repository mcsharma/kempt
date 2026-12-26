-- CreateEnum
CREATE TYPE "AgentSessionStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'MAX_STEPS');

-- CreateEnum
CREATE TYPE "AgentSessionEventType" AS ENUM ('PROMPT', 'ASSISTANT', 'TOOL_CALL', 'NUDGE', 'ERROR');

-- CreateTable
CREATE TABLE "agent_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "changeRequestId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "status" "AgentSessionStatus" NOT NULL DEFAULT 'RUNNING',
    "branchName" TEXT,
    "baseCommitSha" TEXT,
    "diffPatch" TEXT,
    "summary" TEXT,
    "failureReason" TEXT,
    "steps" INTEGER NOT NULL DEFAULT 0,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "cachedTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "reasoningTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "agent_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_session_events" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "step" INTEGER NOT NULL,
    "type" "AgentSessionEventType" NOT NULL,
    "payload" JSONB NOT NULL,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_session_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_sessions_userId_startedAt_idx" ON "agent_sessions"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "agent_sessions_changeRequestId_startedAt_idx" ON "agent_sessions"("changeRequestId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "agent_sessions_changeRequestId_attempt_key" ON "agent_sessions"("changeRequestId", "attempt");

-- CreateIndex
CREATE INDEX "agent_session_events_sessionId_step_idx" ON "agent_session_events"("sessionId", "step");

-- CreateIndex
CREATE UNIQUE INDEX "agent_session_events_sessionId_seq_key" ON "agent_session_events"("sessionId", "seq");

-- AddForeignKey
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_changeRequestId_fkey" FOREIGN KEY ("changeRequestId") REFERENCES "change_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_session_events" ADD CONSTRAINT "agent_session_events_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "agent_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
