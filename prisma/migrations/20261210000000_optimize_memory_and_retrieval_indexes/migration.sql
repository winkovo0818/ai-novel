CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE "StoryMemoryRecord"
  ADD COLUMN "entity_refs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "StoryMemoryRecord_entity_refs_gin_idx"
  ON "StoryMemoryRecord" USING GIN ("entity_refs");

CREATE INDEX "MemoryChunk_text_trgm_idx"
  ON "MemoryChunk" USING GIN ("text" gin_trgm_ops);
