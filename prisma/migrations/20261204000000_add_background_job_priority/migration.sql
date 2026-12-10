-- AlterTable
ALTER TABLE "BackgroundJob" ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "BackgroundJob_status_available_at_priority_created_at_idx" ON "BackgroundJob"("status", "available_at", "priority" DESC, "created_at");
