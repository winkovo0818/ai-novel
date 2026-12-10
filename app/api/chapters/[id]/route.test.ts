import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.fn();
const deleteFn = vi.fn();
const findUnique = vi.fn();
const createVersion = vi.fn();
const findFirstVersion = vi.fn();
const findManyVersion = vi.fn();
const deleteManyVersion = vi.fn();
const enqueueJob = vi.fn().mockResolvedValue({ id: "job-1", type: "summarize_chapter", status: "pending" });
const runPendingJobsForNovel = vi.fn().mockResolvedValue(0);

vi.mock("@/lib/jobs/queue", () => ({
  enqueueJob,
  runPendingJobsForNovel,
}));

const getRequiredUserId = vi.fn();

const txClient = {
  backgroundJob: { create: enqueueJob },
  chapterDraft: { update },
  chapterVersion: {
    create: createVersion,
    findFirst: findFirstVersion,
    findMany: findManyVersion,
    deleteMany: deleteManyVersion,
  },
};
const $transaction = vi.fn(async (cb: (tx: typeof txClient) => unknown) => cb(txClient));

vi.mock("@/lib/db", () => ({
  prisma: {
    chapterDraft: { findUnique, update, delete: deleteFn },
    backgroundJob: { create: enqueueJob }, // F1：路由批准后 best-effort 入队 backfill_state
    chapterVersion: {
      create: createVersion,
      findFirst: findFirstVersion,
      findMany: findManyVersion,
      deleteMany: deleteManyVersion,
    },
    $transaction,
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getRequiredUserId,
}));

describe("PATCH /api/chapters/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRequiredUserId.mockResolvedValue("user-1");
    findFirstVersion.mockResolvedValue(null);
    findManyVersion.mockResolvedValue([]);
  });

  it("updates chapter content and status, creating a status_change version on autosave", async () => {
    const { PATCH } = await import("./route");
    const chapter = {
      id: "chapter-1",
      content: "正文",
      status: "done",
    };
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", status: "draft", version: 0, novel: { user_id: "user-1" } });
    update.mockResolvedValue(chapter);

    const response = await PATCH(request({ content: "正文", status: "done" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true, data: chapter });
    expect(update).toHaveBeenCalledWith({
      where: { id: "chapter-1", version: 0 },
      data: {
        content: "正文",
        status: "done",
        summary_dirty: true,
        index_dirty: true,
        version: { increment: 1 },
      },
    });
    expect(createVersion).toHaveBeenCalledTimes(1);
    expect(createVersion).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ chapter_id: "chapter-1", source: "status_change" }),
      }),
    );
  });

  it("enqueues a backfill_state job when approving a draft chapter (F1)", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", status: "draft", version: 0, novel_id: "novel-1", novel: { user_id: "user-1" } });
    update.mockResolvedValue({ id: "chapter-1", status: "done" });

    const response = await PATCH(request({ status: "done" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    expect(response.status).toBe(200);
    expect(enqueueJob).toHaveBeenCalledWith({ data: expect.objectContaining({ type: "backfill_state", novel_id: "novel-1" }) });
  });

  it("does NOT create a version on default (autosave) content-only PATCH", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", status: "draft", version: 0, novel: { user_id: "user-1" } });
    update.mockResolvedValue({ id: "chapter-1", content: "new", status: "draft" });

    const response = await PATCH(request({ content: "new" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    expect(response.status).toBe(200);
    expect(createVersion).not.toHaveBeenCalled();
  });

  it("creates a version when source=manual is provided", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", status: "draft", version: 0, novel: { user_id: "user-1" } });
    update.mockResolvedValue({ id: "chapter-1", content: "new", status: "draft" });

    await PATCH(request({ content: "new", source: "manual" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    expect(createVersion).toHaveBeenCalledTimes(1);
    expect(createVersion).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ source: "manual" }),
      }),
    );
  });

  it("creates a version when source=ai is provided", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", status: "draft", version: 0, novel: { user_id: "user-1" } });
    update.mockResolvedValue({ id: "chapter-1", content: "ai-out", status: "draft" });

    await PATCH(request({ content: "ai-out", source: "ai" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    expect(createVersion).toHaveBeenCalledTimes(1);
    expect(createVersion).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ source: "ai" }),
      }),
    );
  });

  it("skips version creation when latest version has the same content_hash", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "same", status: "draft", version: 0, novel: { user_id: "user-1" } });
    update.mockResolvedValue({ id: "chapter-1", content: "new", status: "draft" });
    const { createHash } = await import("node:crypto");
    const sameHash = createHash("md5").update("same").digest("hex");
    findFirstVersion.mockResolvedValue({ content_hash: sameHash });

    await PATCH(request({ content: "new", source: "manual" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    expect(createVersion).not.toHaveBeenCalled();
  });

  it("prunes oldest versions beyond the per-chapter cap", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", status: "draft", version: 0, novel: { user_id: "user-1" } });
    update.mockResolvedValue({ id: "chapter-1", content: "new", status: "draft" });
    findManyVersion.mockResolvedValue([{ id: "old-1" }, { id: "old-2" }]);

    await PATCH(request({ content: "new", source: "manual" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    expect(deleteManyVersion).toHaveBeenCalledWith({
      where: { id: { in: ["old-1", "old-2"] } },
    });
  });

  it("returns CHAPTER_NOT_FOUND when the draft does not exist", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue(null);

    const response = await PATCH(request({ content: "正文" }), {
      params: Promise.resolve({ id: "missing" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json.error.code).toBe("CHAPTER_NOT_FOUND");
    expect(json.error.retryable).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it("hides a user-owned chapter from a different user", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", novel: { user_id: "owner-1" } });
    getRequiredUserId.mockResolvedValue("owner-2");

    const response = await PATCH(request({ content: "正文" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json.error.code).toBe("CHAPTER_NOT_FOUND");
    expect(update).not.toHaveBeenCalled();
  });

  it("returns 401 when not authenticated", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", novel: { user_id: null } });
    getRequiredUserId.mockRejectedValue(new Error("UNAUTHORIZED"));

    const response = await PATCH(request({ content: "正文" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();

    expect(response.status).toBe(401);
    expect(json.error.code).toBe("UNAUTHORIZED");
  });

  it("rolls back the chapter update if version creation fails", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", status: "draft", version: 0, novel: { user_id: "user-1" } });
    update.mockResolvedValue({ id: "chapter-1", content: "new", status: "draft" });
    createVersion.mockRejectedValue(new Error("version insert failed"));

    // Simulate a real prisma.$transaction: when the callback throws, the
    // wrapper rejects so the caller sees the error and the entire batch is
    // treated as failed.
    $transaction.mockImplementationOnce(async (cb) => cb(txClient));

    const response = await PATCH(request({ content: "new", source: "manual" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error.code).toBe("INTERNAL");
  });

  // ─────────────────────────────────────────────
  // M3.6 optimistic-lock conflict handling
  // ─────────────────────────────────────────────

  it("rejects with 409 when expected_version does not match the row", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({
      id: "chapter-1",
      title: "t",
      content: "server-side",
      status: "draft",
      version: 7,
      novel: { user_id: "user-1" },
    });

    const response = await PATCH(
      request({ content: "client-write", source: "manual", expected_version: 3 }),
      { params: Promise.resolve({ id: "chapter-1" }) },
    );
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("CHAPTER_VERSION_CONFLICT");
    expect(json.error.retryable).toBe(false);
    // Latest server row should ride along, with the join field stripped
    expect(json.data).toMatchObject({ id: "chapter-1", content: "server-side", version: 7 });
    expect(json.data.novel).toBeUndefined();
    expect(update).not.toHaveBeenCalled();
  });

  it("succeeds and increments version when expected_version matches", async () => {
    const { PATCH } = await import("./route");
    // clearAllMocks() in beforeEach does not reset mockResolved/Rejected from
    // earlier tests, so re-establish a clean resolution for createVersion.
    createVersion.mockResolvedValue({ id: "ver-1" });
    findUnique.mockResolvedValue({
      id: "chapter-1",
      title: "t",
      content: "old",
      status: "draft",
      version: 4,
      novel: { user_id: "user-1" },
    });
    update.mockResolvedValue({ id: "chapter-1", content: "fresh", status: "draft", version: 5 });

    const response = await PATCH(
      request({ content: "fresh", source: "manual", expected_version: 4 }),
      { params: Promise.resolve({ id: "chapter-1" }) },
    );

    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith({
      where: { id: "chapter-1", version: 4 },
      data: {
        content: "fresh",
        summary_dirty: true,
        index_dirty: true,
        version: { increment: 1 },
      },
    });
  });

  it("rejects with 400 INVALID_INPUT when expected_version is omitted (P0-3)", async () => {
    const { PATCH } = await import("./route");
    // Bypass the test helper (which now injects a default expected_version)
    // so we can verify the schema itself refuses requests that don't carry
    // an optimistic-lock guard. The route must short-circuit before any
    // DB lookup — adopting a back-compat path here is what the P0-3 fix
    // explicitly closes.
    const rawRequest = new Request("http://localhost/api/chapters/chapter-1", {
      method: "PATCH",
      body: JSON.stringify({ content: "next", source: "manual" }),
    });
    const response = await PATCH(rawRequest, {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.code).toBe("INVALID_INPUT");
    expect(findUnique).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  // ─────────────────────────────────────────────
  // M3.1 dirty-flag behavior
  // ─────────────────────────────────────────────

  it("does NOT set dirty flags when content is unchanged (title-only PATCH)", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({
      id: "chapter-1",
      title: "old-title",
      content: "stable",
      status: "draft",
      version: 0,
      novel: { user_id: "user-1" },
    });
    update.mockResolvedValue({ id: "chapter-1", title: "new-title", content: "stable", status: "draft" });

    await PATCH(request({ title: "new-title" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    // Title-only edits don't invalidate the chapter summary or RAG index, so
    // the batch-flush button shouldn't light up for these.
    expect(update).toHaveBeenCalledWith({
      where: { id: "chapter-1", version: 0 },
      data: { title: "new-title", version: { increment: 1 } },
    });
  });

  it("does NOT set dirty flags when content payload equals existing content", async () => {
    const { PATCH } = await import("./route");
    findUnique.mockResolvedValue({
      id: "chapter-1",
      title: "t",
      content: "same-content",
      status: "draft",
      version: 0,
      novel: { user_id: "user-1" },
    });
    update.mockResolvedValue({ id: "chapter-1", content: "same-content", status: "draft" });

    await PATCH(request({ content: "same-content" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });

    expect(update).toHaveBeenCalledWith({
      where: { id: "chapter-1", version: 0 },
      data: { content: "same-content", version: { increment: 1 } },
    });
  });
});

it("returns 409 when another writer wins after the initial read", async () => {
  findUnique.mockResolvedValue({ id: "chapter-1", title: "t", content: "old", version: 0,
    status: "draft", novel_id: "n", novel: { user_id: "user-1" } });
  getRequiredUserId.mockResolvedValue("user-1");
  update.mockRejectedValueOnce({ code: "P2025" });
  const response = await (await import("./route")).PATCH(request({ title: "new", expected_version: 0 }), {
    params: Promise.resolve({ id: "chapter-1" }),
  });
  expect(response.status).toBe(409);
  expect((await response.json()).error.code).toBe("CHAPTER_VERSION_CONFLICT");
});

describe("DELETE /api/chapters/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRequiredUserId.mockResolvedValue("user-1");
  });

  it("deletes a chapter", async () => {
    const { DELETE } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", novel: { user_id: "user-1" } });
    deleteFn.mockResolvedValue({ id: "chapter-1" });

    const response = await DELETE(new Request("http://localhost/api/chapters/chapter-1", { method: "DELETE" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(deleteFn).toHaveBeenCalledWith({ where: { id: "chapter-1" } });
  });

  it("returns 404 for missing chapter", async () => {
    const { DELETE } = await import("./route");
    findUnique.mockResolvedValue(null);

    const response = await DELETE(new Request("http://localhost/api/chapters/missing", { method: "DELETE" }), {
      params: Promise.resolve({ id: "missing" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json.error.code).toBe("CHAPTER_NOT_FOUND");
  });

  it("denies deletion for a different user", async () => {
    const { DELETE } = await import("./route");
    findUnique.mockResolvedValue({ id: "chapter-1", novel: { user_id: "owner-1" } });
    getRequiredUserId.mockResolvedValue("owner-2");

    const response = await DELETE(new Request("http://localhost/api/chapters/chapter-1", { method: "DELETE" }), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json.error.code).toBe("CHAPTER_NOT_FOUND");
    expect(deleteFn).not.toHaveBeenCalled();
  });
});

describe("GET /api/chapters/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRequiredUserId.mockResolvedValue("user-1");
  });

  it("returns 401 when unauthenticated", async () => {
    const { GET } = await import("./route");
    getRequiredUserId.mockRejectedValue(new Error("Unauthorized"));
    const response = await GET(new Request("http://localhost/api/chapters/chapter-1"), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    expect(response.status).toBe(401);
  });

  it("denies reading another user's chapter", async () => {
    const { GET } = await import("./route");
    findUnique.mockResolvedValue({
      id: "chapter-1",
      novel_id: "novel-1",
      chapter_index: 1,
      title: "第一章",
      content: "秘密内容",
      status: "done",
      version: 1,
      updated_at: new Date("2026-12-10T00:00:00Z"),
      novel: { user_id: "owner-2", deleted_at: null },
    });
    const response = await GET(new Request("http://localhost/api/chapters/chapter-1"), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    expect(response.status).toBe(404);
  });

  it("returns full chapter content for owner", async () => {
    const { GET } = await import("./route");
    findUnique.mockResolvedValue({
      id: "chapter-1",
      novel_id: "novel-1",
      chapter_index: 1,
      title: "雨夜火房",
      content: "沈言蹲在灶前，听见后山剑鸣。",
      status: "done",
      version: 2,
      updated_at: new Date("2026-12-10T00:00:00Z"),
      novel: { user_id: "user-1", deleted_at: null },
    });
    const response = await GET(new Request("http://localhost/api/chapters/chapter-1"), {
      params: Promise.resolve({ id: "chapter-1" }),
    });
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json).toEqual({
      ok: true,
      data: {
        id: "chapter-1",
        novel_id: "novel-1",
        chapter_index: 1,
        title: "雨夜火房",
        content: "沈言蹲在灶前，听见后山剑鸣。",
        status: "done",
        version: 2,
        updated_at: "2026-12-10T00:00:00.000Z",
      },
    });
  });
});

function request(body: unknown) {
  // P0-3: expected_version is now required by the schema. Tests that don't
  // care about optimistic locking pass through this helper, which defaults
  // to 0 to match the mocked rows' `version: 0`. Tests that DO care about
  // version mismatch override the field explicitly.
  const merged = { expected_version: 0, ...(body as Record<string, unknown>) };
  return new Request("http://localhost/api/chapters/chapter-1", {
    method: "PATCH",
    body: JSON.stringify(merged),
  });
}
