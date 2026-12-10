import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequiredUserId: vi.fn(),
  isRateLimited: vi.fn(),
  startAutopilotNovel: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getRequiredUserId: mocks.getRequiredUserId,
}));

vi.mock("@/lib/auth/rateLimit", () => ({
  isRateLimited: mocks.isRateLimited,
}));

vi.mock("@/lib/agent/autopilot", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/agent/autopilot")>()),
  startAutopilotNovel: mocks.startAutopilotNovel,
}));

import { POST } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRequiredUserId.mockResolvedValue("user-1");
  mocks.isRateLimited.mockResolvedValue(false);
  mocks.startAutopilotNovel.mockResolvedValue({
    novel_id: "novel-1",
    run_id: "run-1",
    title: "测试书名",
    tier: "short",
    target_total_chapters: 10,
    initial_horizon: 10,
    cost_cap_cny: 15,
    estimated_cost_range_cny: "¥3–¥8",
  });
});

describe("POST /api/novels/autopilot", () => {
  it("returns 401 when unauthenticated", async () => {
    mocks.getRequiredUserId.mockRejectedValue(new Error("Unauthorized"));
    const res = await POST(
      new Request("http://localhost/api/novels/autopilot", {
        method: "POST",
        body: JSON.stringify({ idea: "主角开局觉醒剑魂", tier: "short" }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 429 when rate limited", async () => {
    mocks.isRateLimited.mockResolvedValue(true);
    const res = await POST(
      new Request("http://localhost/api/novels/autopilot", {
        method: "POST",
        body: JSON.stringify({ idea: "主角开局觉醒剑魂", tier: "short" }),
      }),
    );
    expect(res.status).toBe(429);
  });

  it("returns 400 when idea is too short", async () => {
    const res = await POST(
      new Request("http://localhost/api/novels/autopilot", {
        method: "POST",
        body: JSON.stringify({ idea: "短", tier: "short" }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("launches autopilot novel and returns 201", async () => {
    const res = await POST(
      new Request("http://localhost/api/novels/autopilot", {
        method: "POST",
        body: JSON.stringify({
          idea: "火房杂役雨夜觉醒上古剑魂，逆袭查明父母旧案。",
          tier: "medium",
          cost_cap_cny: 35,
        }),
      }),
    );
    const json = await res.json();
    expect(res.status).toBe(201);
    expect(json.ok).toBe(true);
    expect(json.data).toMatchObject({ novel_id: "novel-1", run_id: "run-1" });
    expect(mocks.startAutopilotNovel).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ tier: "medium", cost_cap_cny: 35 }),
    );
  });
});
