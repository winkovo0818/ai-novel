CREATE TABLE "judge_snapshots" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "novel_id" TEXT NOT NULL REFERENCES "Novel"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "run_id" TEXT,
  "chapter_index" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished_at" TIMESTAMP(3),
  "mode" TEXT NOT NULL,
  "prompt_version" TEXT NOT NULL,
  "requested_model" TEXT,
  "response_model" TEXT,
  "request_settings" JSONB NOT NULL,
  "messages" JSONB NOT NULL,
  "window_chapters" JSONB NOT NULL,
  "open_expectations" JSONB NOT NULL,
  "quality_floor" DOUBLE PRECISION NOT NULL,
  "heuristic_pct" DOUBLE PRECISION NOT NULL,
  "gate_pass" BOOLEAN NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "verdict" JSONB,
  "macro_score" DOUBLE PRECISION,
  "comparable_pct" DOUBLE PRECISION,
  "would_block" BOOLEAN
);

CREATE INDEX "judge_snapshots_novel_id_run_id_chapter_index_created_at_idx"
  ON "judge_snapshots"("novel_id", "run_id", "chapter_index", "created_at");
