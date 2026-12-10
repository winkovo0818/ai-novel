import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequiredUserId: vi.fn(),
  novelFindMany: vi.fn(),
  runFindMany: vi.fn(),
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
}));

vi.stubGlobal("React", {
  createElement: (type: unknown, props: Record<string, unknown> | null) => ({ type, props: props ?? {} }),
});

vi.mock("react/jsx-runtime", () => ({
  jsx: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
  jsxs: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
  Fragment: "Fragment",
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("@/lib/auth/session", () => ({
  getRequiredUserId: mocks.getRequiredUserId,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    novel: { findMany: mocks.novelFindMany },
    novelGenerationRun: { findMany: mocks.runFindMany },
  },
}));

vi.mock("./_components/AutopilotLaunchClient", () => ({
  AutopilotLaunchClient: "AutopilotLaunchClient",
}));

import AutopilotPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.novelFindMany.mockResolvedValue([]);
  mocks.runFindMany.mockResolvedValue([]);
});

describe("AutopilotPage", () => {
  it("redirects unauthenticated visitors to /login", async () => {
    mocks.getRequiredUserId.mockRejectedValue(new Error("Unauthorized"));
    await expect(AutopilotPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("renders AutopilotLaunchClient with recent autonomous runs prioritized cleanly", async () => {
    mocks.getRequiredUserId.mockResolvedValue("user-1");
    mocks.novelFindMany.mockResolvedValue([
      { id: "n-done", title: "逆魂纪" },
      { id: "n-live", title: "剑骨焚天" },
    ]);
    mocks.runFindMany.mockResolvedValue([
      {
        novel_id: "n-done",
        status: "completed",
        current_chapter: 10,
        total_chapters: 10,
        config: {},
        updated_at: new Date("2026-12-10T02:00:00Z"),
      },
      {
        novel_id: "n-live",
        status: "running",
        current_chapter: 9,
        total_chapters: 10,
        config: { stop_after_chapter: 10 },
        updated_at: new Date("2026-12-10T04:00:00Z"),
      },
    ]);

    const rendered = (await AutopilotPage()) as unknown as {
      type: string;
      props: { recentRuns?: Array<{ novel_id: string; status: string }> };
    };
    expect(rendered.type).toBe("AutopilotLaunchClient");
    expect(rendered.props.recentRuns?.map((r) => r.novel_id)).toEqual(["n-live", "n-done"]);
  });
});
