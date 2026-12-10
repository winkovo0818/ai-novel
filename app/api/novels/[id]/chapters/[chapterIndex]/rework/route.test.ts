import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequiredUserId: vi.fn(),
  isRateLimited: vi.fn(),
  novelFindUnique: vi.fn(),
  runFindFirst: vi.fn(),
  jobFindFirst: vi.fn(),
  jobCreate: vi.fn(),
  kickInProcessWorker: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getRequiredUserId: mocks.getRequiredUserId,
}));

vi.mock("@/lib/auth/rateLimit", () => ({
  isRateLimited: mocks.isRateLimited,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    novel: { findUnique: mocks.novelFindUnique },
    novelGenerationRun: { findFirst: mocks.runFindFirst },
    backgroundJob: { findFirst: mocks.jobFindFirst, create: mocks.jobCreate },
  },
}));

vi.mock("@/lib/jobs/inProcessWorker", () => ({
  kickInProcessWorker: mocks.kickInProcessWorker,
}));

import { GET, POST } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRequiredUserId.mockResolvedValue("user-1");
  mocks.isRateLimited.mockResolvedValue(false);
  mocks.novelFindUnique.mockResolvedValue({
    id: "n-1",
    user_id: "user-1",
    deleted_at: null,
    bible: { id: "b-1" },
    chapters: [{ id: "ch-3", content: "原有第三章正文" }],
  });
  mocks.runFindFirst.mockResolvedValue(null);
  mocks.jobFindFirst.mockResolvedValue(null);
  mocks.jobCreate.mockResolvedValue({ id: "job-rework-1", status: "pending" });
});

describe("POST /api/novels/[id]/chapters/[chapterIndex]/rework", () => {
  it("returns 401 when unauthenticated", async () => {
    mocks.getRequiredUserId.mockRejectedValue(new Error("Unauthorized"));
    const res = await POST(
      new Request("http://localhost/api/novels/n-1/chapters/3/rework", {
        method: "POST",
        body: JSON.stringify({ instruction: "增强冲突" }),
      }),
      { params: Promise.resolve({ id: "n-1", chapterIndex: "3" }) },
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 on invalid chapter index or empty instruction", async () => {
    const badIndex = await POST(
      new Request("http://localhost/api/novels/n-1/chapters/0/rework", {
        method: "POST",
        body: JSON.stringify({ instruction: "增强冲突" }),
      }),
      { params: Promise.resolve({ id: "n-1", chapterIndex: "0" }) },
    );
    expect(badIndex.status).toBe(400);

    const badInstruction = await POST(
      new Request("http://localhost/api/novels/n-1/chapters/3/rework", {
        method: "POST",
        body: JSON.stringify({ instruction: "短" }),
      }),
      { params: Promise.resolve({ id: "n-1", chapterIndex: "3" }) },
    );
    expect(badInstruction.status).toBe(400);
  });

  it("returns 409 when generation run is actively running", async () => {
    mocks.runFindFirst.mockResolvedValue({ id: "run-active" });
    const res = await POST(
      new Request("http://localhost/api/novels/n-1/chapters/3/rework", {
        method: "POST",
        body: JSON.stringify({ instruction: "把对话写得更有压迫感" }),
      }),
      { params: Promise.resolve({ id: "n-1", chapterIndex: "3" }) },
    );
    expect(res.status).toBe(409);
  });

  it("enqueues rework_chapter job, kicks worker, and returns 202", async () => {
    const res = await POST(
      new Request("http://localhost/api/novels/n-1/chapters/3/rework", {
        method: "POST",
        body: JSON.stringify({ instruction: "让沈言当众震碎木牌反制执事" }),
      }),
      { params: Promise.resolve({ id: "n-1", chapterIndex: "3" }) },
    );
    const json = await res.json();

    expect(res.status).toBe(202);
    expect(json).toEqual({
      ok: true,
      data: {
        job_id: "job-rework-1",
        status: "pending",
        chapter_index: 3,
      },
    });
    expect(mocks.jobCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        novel_id: "n-1",
        type: "rework_chapter",
        payload: expect.objectContaining({
          novel_id: "n-1",
          chapter_index: 3,
          instruction: "让沈言当众震碎木牌反制执事",
        }),
      }),
    });
    expect(mocks.kickInProcessWorker).toHaveBeenCalledTimes(1);
  });
});

describe("GET /api/novels/[id]/chapters/[chapterIndex]/rework", () => {
  it("returns rework job status when found", async () => {
    const now = new Date("2026-12-10T02:10:00Z");
    mocks.jobFindFirst.mockResolvedValue({
      id: "job-rework-1",
      status: "done",
      last_error: null,
      created_at: now,
      finished_at: now,
      updated_at: now,
    });

    const res = await GET(
      new Request("http://localhost/api/novels/n-1/chapters/3/rework?jobId=job-rework-1"),
      { params: Promise.resolve({ id: "n-1", chapterIndex: "3" }) },
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toMatchObject({
      found: true,
      chapter_index: 3,
      job_id: "job-rework-1",
      status: "done",
    });
  });
});
