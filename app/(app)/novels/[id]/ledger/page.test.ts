import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequiredUserId: vi.fn(),
  novelFindUnique: vi.fn(),
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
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
  notFound: mocks.notFound,
}));

vi.mock("@/lib/auth/session", () => ({
  getRequiredUserId: mocks.getRequiredUserId,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    novel: { findUnique: mocks.novelFindUnique },
  },
}));

vi.mock("./_components/CreationLedgerClient", () => ({
  CreationLedgerClient: "CreationLedgerClient",
}));

import NovelLedgerPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("NovelLedgerPage", () => {
  it("redirects unauthenticated visitors to /login", async () => {
    mocks.getRequiredUserId.mockRejectedValue(new Error("Unauthorized"));
    await expect(NovelLedgerPage({ params: Promise.resolve({ id: "novel-1" }) })).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("hides foreign or deleted novels behind notFound", async () => {
    mocks.getRequiredUserId.mockResolvedValue("user-1");
    mocks.novelFindUnique.mockResolvedValue({
      id: "novel-1",
      title: "逆魂纪",
      user_id: "other-user",
      deleted_at: null,
    });
    await expect(NovelLedgerPage({ params: Promise.resolve({ id: "novel-1" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders CreationLedgerClient for owned novels", async () => {
    mocks.getRequiredUserId.mockResolvedValue("user-1");
    mocks.novelFindUnique.mockResolvedValue({
      id: "novel-1",
      title: "逆魂纪",
      user_id: "user-1",
      deleted_at: null,
    });
    const rendered = (await NovelLedgerPage({ params: Promise.resolve({ id: "novel-1" }) })) as unknown as {
      type: string;
      props: Record<string, unknown>;
    };
    expect(rendered.type).toBe("CreationLedgerClient");
    expect(rendered.props).toMatchObject({ novelId: "novel-1", initialTitle: "逆魂纪" });
  });
});
