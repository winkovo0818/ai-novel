import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatAlertWebhookBody,
  sendGenerationAlertWebhook,
  signAlertWebhookBody,
  type GenerationAlertWebhookEvent,
} from "./alertWebhook";

const sampleEvent: GenerationAlertWebhookEvent = {
  runId: "run-123",
  novelId: "novel-1",
  novelTitle: "逆魂纪",
  kind: "review",
  message: "第 18 章存在状态同步冲突",
  status: "needs_review",
  pauseReason: "state_diff_review",
  currentChapter: 18,
  totalChapters: 100,
  occurredAt: "2026-12-10T01:00:00.000Z",
};

describe("alertWebhook", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("formats json, feishu, and slack payloads cleanly", () => {
    expect(formatAlertWebhookBody(sampleEvent, "json")).toMatchObject({
      event: "generation.alert",
      runId: "run-123",
      kind: "review",
    });

    const feishu = formatAlertWebhookBody(sampleEvent, "feishu") as {
      msg_type: string;
      content: { text: string };
    };
    expect(feishu.msg_type).toBe("text");
    expect(feishu.content.text).toContain("[REVIEW]");
    expect(feishu.content.text).toContain("《逆魂纪》");
    expect(feishu.content.text).toContain("Ch 18/100");

    const slack = formatAlertWebhookBody(sampleEvent, "slack") as { text: string };
    expect(slack.text).toContain("state_diff_review");
  });

  it("computes sha256 HMAC signatures", () => {
    const sig = signAlertWebhookBody('{"ok":true}', "top-secret");
    expect(sig).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(sig).toBe(signAlertWebhookBody('{"ok":true}', "top-secret"));
    expect(sig).not.toBe(signAlertWebhookBody('{"ok":false}', "top-secret"));
  });

  it("skips dispatch when ALERT_WEBHOOK_URL is unset or invalid", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await sendGenerationAlertWebhook(sampleEvent)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("ALERT_WEBHOOK_URL", "ftp://example.com/hook");
    expect(await sendGenerationAlertWebhook(sampleEvent)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("respects ALERT_WEBHOOK_KINDS allowlist", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ALERT_WEBHOOK_URL", "https://hooks.example.test/alert");
    vi.stubEnv("ALERT_WEBHOOK_KINDS", "failed,budget");

    expect(await sendGenerationAlertWebhook(sampleEvent)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts signed payloads and fails open on HTTP or network errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ALERT_WEBHOOK_URL", "https://hooks.example.test/alert");
    vi.stubEnv("ALERT_WEBHOOK_FORMAT", "feishu");
    vi.stubEnv("ALERT_WEBHOOK_SECRET", "webhook-secret");

    expect(await sendGenerationAlertWebhook(sampleEvent)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://hooks.example.test/alert");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-alert-signature"]).toBe(
      signAlertWebhookBody(String(init.body), "webhook-secret"),
    );

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(new Response("bad gateway", { status: 502 }));
    expect(await sendGenerationAlertWebhook(sampleEvent)).toBe(false);

    fetchMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    expect(await sendGenerationAlertWebhook(sampleEvent)).toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });
});
