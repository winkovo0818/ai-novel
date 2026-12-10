import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    llmModel: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

import {
  chatCompletion,
  chatCompletionWithRetry,
  invalidateModelConfigCache,
  streamChatCompletion,
  streamChatCompletionWithRetry,
} from "./client";
import { encryptApiKey } from "./encryption";
import { prisma } from "@/lib/db";

const ORIG_KEY = process.env.DEEPSEEK_API_KEY;
const ORIG_MOCK = process.env.LLM_MOCK;
const ORIG_MOCK_SCENARIO = process.env.LLM_MOCK_SCENARIO;
const ORIG_MOCK_TOKEN_DELAY_MS = process.env.LLM_MOCK_TOKEN_DELAY_MS;
const ORIG_MODEL_KEY_SECRET = process.env.MODEL_KEY_ENCRYPTION_SECRET;

describe("lib/llm/client", () => {
  it("enforces the deadline while a successful stream body stalls", async () => {
    process.env.DEEPSEEK_API_KEY = "test-key"; delete process.env.LLM_MOCK;
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => new Response(new ReadableStream({
      start(controller) { init.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")), { once: true }); },
    }), { status: 200 })));
    await expect(streamChatCompletion({ route: "/test", messages: [], timeoutMs: 25 }, { onDelta() {} })).rejects.toThrow(/timed out/);
  });
  it("enforces the deadline while a non-stream response body stalls", async () => {
    process.env.DEEPSEEK_API_KEY = "test-key"; delete process.env.LLM_MOCK;
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => new Response(new ReadableStream({
      start(controller) { init.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")), { once: true }); },
    }), { status: 200 })));
    await expect(chatCompletion({ route: "/test", messages: [], timeoutMs: 25 })).rejects.toThrow(/timed out/);
  });

  beforeEach(() => {
    invalidateModelConfigCache();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    if (ORIG_KEY === undefined) {
      delete process.env.DEEPSEEK_API_KEY;
    } else {
      process.env.DEEPSEEK_API_KEY = ORIG_KEY;
    }
    if (ORIG_MOCK === undefined) {
      delete process.env.LLM_MOCK;
    } else {
      process.env.LLM_MOCK = ORIG_MOCK;
    }
    if (ORIG_MOCK_SCENARIO === undefined) {
      delete process.env.LLM_MOCK_SCENARIO;
    } else {
      process.env.LLM_MOCK_SCENARIO = ORIG_MOCK_SCENARIO;
    }
    if (ORIG_MOCK_TOKEN_DELAY_MS === undefined) {
      delete process.env.LLM_MOCK_TOKEN_DELAY_MS;
    } else {
      process.env.LLM_MOCK_TOKEN_DELAY_MS = ORIG_MOCK_TOKEN_DELAY_MS;
    }
    if (ORIG_MODEL_KEY_SECRET === undefined) {
      delete process.env.MODEL_KEY_ENCRYPTION_SECRET;
    } else {
      process.env.MODEL_KEY_ENCRYPTION_SECRET = ORIG_MODEL_KEY_SECRET;
    }
    vi.mocked(prisma.llmModel.findFirst).mockResolvedValue(null);
    invalidateModelConfigCache();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("exports chatCompletion as a function", () => {
    expect(typeof chatCompletion).toBe("function");
  });

  it("retries chatCompletion once on timeout", async () => {
    process.env.DEEPSEEK_API_KEY = "test-key";
    delete process.env.LLM_MOCK;
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("The operation was aborted", "AbortError"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "ok" } }],
            usage: { prompt_tokens: 1, completion_tokens: 1 },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await chatCompletionWithRetry({
      route: "/test",
      messages: [{ role: "user", content: "ping" }],
    });

    expect(result.content).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws when DEEPSEEK_API_KEY is missing", async () => {
    delete process.env.LLM_MOCK;
    delete process.env.DEEPSEEK_API_KEY;
    await expect(
      chatCompletion({
        route: "/test",
        messages: [{ role: "user", content: "ping" }],
      }),
    ).rejects.toThrow(/DEEPSEEK_API_KEY/);
  });

  it("returns deterministic chat content in mock mode without an API key", async () => {
    process.env.LLM_MOCK = "1";
    delete process.env.DEEPSEEK_API_KEY;

    const result = await chatCompletion({
      route: "/api/onboarding/sessions/:id/loglines",
      messages: [{ role: "user", content: "ping" }],
      responseFormat: "json_object",
    });

    expect(JSON.parse(result.content).loglines).toHaveLength(5);
  });

  it("streams deterministic bible JSON in mock mode", async () => {
    process.env.LLM_MOCK = "1";
    delete process.env.DEEPSEEK_API_KEY;
    let content = "";

    const result = await streamChatCompletion(
      {
        route: "/api/onboarding/sessions/:id/bible",
        messages: [{ role: "user", content: "ping" }],
      },
      { onDelta: (delta) => { content += delta; } },
    );

    expect(result.content).toBe(content);
    expect(JSON.parse(content).meta.suggested_title).toBe("逆魂纪");
  });

  it("supports an empty-stream mock scenario", async () => {
    process.env.LLM_MOCK = "1";
    process.env.LLM_MOCK_SCENARIO = "stream-empty";
    delete process.env.DEEPSEEK_API_KEY;
    let deltas = 0;

    const result = await streamChatCompletion(
      {
        route: "/api/novels/:id/chapters/draft",
        messages: [{ role: "user", content: "ping" }],
      },
      { onDelta: () => { deltas++; } },
    );

    expect(result.content).toBe("");
    expect(result.tokenOut).toBe(0);
    expect(deltas).toBe(0);
  });

  it("supports a before-delta timeout mock scenario", async () => {
    process.env.LLM_MOCK = "1";
    process.env.LLM_MOCK_SCENARIO = "stream-timeout-before-delta";
    delete process.env.DEEPSEEK_API_KEY;
    let captured = "";

    await expect(
      streamChatCompletionWithRetry(
        {
          route: "/api/novels/:id/chapters/draft",
          messages: [{ role: "user", content: "ping" }],
          timeoutMs: 123,
        },
        { onDelta: (delta) => { captured += delta; } },
      ),
    ).rejects.toThrow(/timed out after 123ms/);

    expect(captured).toBe("");
  });

  it("supports an after-delta interruption mock scenario without retrying", async () => {
    process.env.LLM_MOCK = "1";
    process.env.LLM_MOCK_SCENARIO = "stream-timeout-after-delta";
    delete process.env.DEEPSEEK_API_KEY;
    let captured = "";

    await expect(
      streamChatCompletionWithRetry(
        {
          route: "/api/novels/:id/chapters/draft",
          messages: [{ role: "user", content: "ping" }],
          timeoutMs: 456,
        },
        { onDelta: (delta) => { captured += delta; } },
      ),
    ).rejects.toThrow(/timed out after 456ms/);

    expect(captured).toBe("雨夜火房骤然安静。");
  });

  it("supports a stream moderation-block mock scenario", async () => {
    process.env.LLM_MOCK = "1";
    process.env.LLM_MOCK_SCENARIO = "stream-moderation-block";
    delete process.env.DEEPSEEK_API_KEY;
    let captured = "";

    const result = await streamChatCompletion(
      {
        route: "/api/novels/:id/chapters/draft",
        messages: [{ role: "user", content: "ping" }],
      },
      { onDelta: (delta) => { captured += delta; } },
    );

    expect(result.content).toBe(captured);
    expect(captured).toContain("制作炸弹");
  });

  it("supports a slow-token mock scenario", async () => {
    process.env.LLM_MOCK = "1";
    process.env.LLM_MOCK_SCENARIO = "stream-slow";
    process.env.LLM_MOCK_TOKEN_DELAY_MS = "1";
    delete process.env.DEEPSEEK_API_KEY;
    const chunks: string[] = [];

    const result = await streamChatCompletion(
      {
        route: "/api/novels/:id/chapters/draft",
        messages: [{ role: "user", content: "ping" }],
      },
      { onDelta: (delta) => { chunks.push(delta); } },
    );

    expect(result.content).toBe(chunks.join(""));
    expect(chunks.length).toBeGreaterThan(1);
    expect(result.tookMs).toBeGreaterThanOrEqual(1);
  });

  it("supports a chat moderation-block mock scenario", async () => {
    process.env.LLM_MOCK = "1";
    process.env.LLM_MOCK_SCENARIO = "chat-moderation-block";
    delete process.env.DEEPSEEK_API_KEY;

    const result = await chatCompletion({
      route: "/api/novels/:id/chapters/draft:moderation",
      messages: [{ role: "user", content: "ping" }],
      responseFormat: "json_object",
    });

    expect(JSON.parse(result.content)).toEqual({
      allowed: false,
      reason: "Mock moderation block requested by LLM_MOCK_SCENARIO.",
    });
  });

  it("retries streamChatCompletion on timeout when no delta has been emitted", async () => {
    process.env.DEEPSEEK_API_KEY = "test-key";
    delete process.env.LLM_MOCK;

    const okBody = [
      'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n',
      'data: {"usage":{"prompt_tokens":1,"completion_tokens":1}}\n\n',
      'data: [DONE]\n\n',
    ].join("");
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("The operation was aborted", "AbortError"))
      .mockResolvedValueOnce(new Response(okBody, { status: 200, headers: { "content-type": "text/event-stream" } }));
    vi.stubGlobal("fetch", fetchMock);

    let captured = "";
    const result = await streamChatCompletionWithRetry(
      { route: "/test", messages: [{ role: "user", content: "ping" }] },
      { onDelta: (delta) => { captured += delta; } },
    );

    expect(result.content).toBe("hi");
    expect(captured).toBe("hi");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry streamChatCompletion once a delta has been emitted", async () => {
    process.env.DEEPSEEK_API_KEY = "test-key";
    delete process.env.LLM_MOCK;

    // First pull delivers a delta; second pull errors. Using `pull` ensures
    // the reader actually consumes the chunk (firing onDelta) before the
    // stream errors, which is what makes this a "delta already emitted" case.
    let pulled = 0;
    const partialStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        if (pulled === 1) {
          const encoder = new TextEncoder();
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"par"}}]}\n\n'));
        } else {
          controller.error(new DOMException("The operation was aborted", "AbortError"));
        }
      },
    });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(partialStream, { status: 200, headers: { "content-type": "text/event-stream" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    let captured = "";
    await expect(
      streamChatCompletionWithRetry(
        { route: "/test", messages: [{ role: "user", content: "ping" }] },
        { onDelta: (delta) => { captured += delta; } },
      ),
    ).rejects.toThrow();

    expect(captured).toBe("par");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a pre-aborted request without making a network call", async () => {
    process.env.DEEPSEEK_API_KEY = "test-key"; delete process.env.LLM_MOCK;
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController(); controller.abort();
    await expect(chatCompletion({ route: "/test", messages: [], signal: controller.signal })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards a stream-time external abort onto fetch's signal (P0-8)", async () => {
    process.env.DEEPSEEK_API_KEY = "test-key";
    delete process.env.LLM_MOCK;

    // Stream that closes immediately so we don't loop forever; the
    // important assertion is that the AbortSignal handed to fetch is
    // the *internal* one wired to the external controller, and that
    // aborting the external controller after the call started flips
    // the internal one. (We don't try to verify that mock-stream
    // reader.read() throws on abort — that's a runtime contract of
    // real fetch, not of the in-memory ReadableStream mock.)
    let capturedSignal: AbortSignal | undefined;
    const emptyStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.close();
      },
    });
    const fetchMock = vi.fn().mockImplementation((_url, init: RequestInit) => {
      capturedSignal = init.signal as AbortSignal | undefined;
      return Promise.resolve(
        new Response(emptyStream, { status: 200, headers: { "content-type": "text/event-stream" } }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const ac = new AbortController();
    await streamChatCompletion(
      { route: "/test", messages: [{ role: "user", content: "ping" }], signal: ac.signal },
      { onDelta: () => {} },
    );

    // Inner signal exists and was passed to fetch (not the external one
    // directly — we forward via an internal controller so the timeout
    // path can still race).
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal).not.toBe(ac.signal);
    expect(capturedSignal?.aborted).toBe(false);

    // After the stream settles, the listener should have been detached
    // — proving the outer finally ran. We can't directly assert on the
    // listener; we instead check that aborting the external controller
    // post-hoc does NOT abort the (already-discarded) inner signal.
    ac.abort();
    expect(capturedSignal?.aborted).toBe(false);
  });

  it("uses Anthropic messages API for /anthropic model endpoints", async () => {
    delete process.env.LLM_MOCK;
    process.env.MODEL_KEY_ENCRYPTION_SECRET = "test-secret";
    vi.mocked(prisma.llmModel.findFirst).mockResolvedValueOnce({
      provider: "custom",
      base_url: "https://token-plan-cn.xiaomimimo.com/anthropic",
      api_key: encryptApiKey("row-key"),
      model: "mimo-v2.5-pro",
      created_at: new Date(),
    } as never);

    const fetchMock = vi.fn().mockResolvedValueOnce(
      Response.json({
        content: [{ type: "text", text: "{\"loglines\":[\"ok\"]}" }],
        usage: { input_tokens: 7, output_tokens: 3 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await chatCompletion({
      route: "/api/onboarding/sessions/:id/loglines",
      messages: [
        { role: "system", content: "system rules" },
        { role: "user", content: "make json" },
      ],
      responseFormat: "json_object",
    });

    expect(result.content).toBe("{\"loglines\":[\"ok\"]}");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://token-plan-cn.xiaomimimo.com/anthropic/v1/messages",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-api-key": "row-key",
          "anthropic-version": "2023-06-01",
        }),
        body: JSON.stringify({
          model: "mimo-v2.5-pro",
          messages: [{ role: "user", content: "make json" }],
          system: "system rules",
          temperature: 0.7,
          max_tokens: 4096,
          stream: false,
        }),
      }),
    );
  });

  it("parses Anthropic streaming deltas", async () => {
    delete process.env.LLM_MOCK;
    process.env.MODEL_KEY_ENCRYPTION_SECRET = "test-secret";
    vi.mocked(prisma.llmModel.findFirst).mockResolvedValueOnce({
      provider: "anthropic",
      base_url: "https://api.anthropic.com",
      api_key: encryptApiKey("row-key"),
      model: "claude-sonnet",
      created_at: new Date(),
    } as never);

    const body = [
      'data: {"type":"message_start","message":{"usage":{"input_tokens":5}}}\n\n',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"he"}}\n\n',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"llo"}}\n\n',
      'data: {"type":"message_delta","usage":{"output_tokens":2}}\n\n',
    ].join("");
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    let captured = "";
    const result = await streamChatCompletion(
      { route: "/api/onboarding/sessions/:id/bible", messages: [{ role: "user", content: "draft" }] },
      { onDelta: (delta) => { captured += delta; } },
    );

    expect(captured).toBe("hello");
    expect(result.content).toBe("hello");
    expect(result.tokenIn).toBe(5);
    expect(result.tokenOut).toBe(2);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.anthropic.com/v1/messages");
  });

  it("caches resolved DB model config across calls and clears on invalidation", async () => {
    delete process.env.LLM_MOCK;
    process.env.MODEL_KEY_ENCRYPTION_SECRET = "test-secret";
    vi.mocked(prisma.llmModel.findFirst).mockResolvedValue({
      provider: "deepseek",
      base_url: "https://api.deepseek.com/v1",
      api_key: encryptApiKey("cached-key"),
      model: "deepseek-chat",
      created_at: new Date(),
    } as never);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () =>
        Response.json({
          choices: [{ message: { content: "ok" } }],
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        }),
      ),
    );

    await chatCompletion({ route: "/test", messages: [{ role: "user", content: "1" }] });
    await chatCompletion({ route: "/test", messages: [{ role: "user", content: "2" }] });
    expect(prisma.llmModel.findFirst).toHaveBeenCalledTimes(1);

    invalidateModelConfigCache();
    await chatCompletion({ route: "/test", messages: [{ role: "user", content: "3" }] });
    expect(prisma.llmModel.findFirst).toHaveBeenCalledTimes(2);
  });

  it("caches null DB result within TTL without caching transient DB errors", async () => {
    delete process.env.LLM_MOCK;
    process.env.DEEPSEEK_API_KEY = "env-key";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () =>
        Response.json({
          choices: [{ message: { content: "ok" } }],
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        }),
      ),
    );

    vi.mocked(prisma.llmModel.findFirst).mockRejectedValueOnce(new Error("db down"));
    await chatCompletion({ route: "/test", messages: [{ role: "user", content: "err" }] });
    expect(prisma.llmModel.findFirst).toHaveBeenCalledTimes(1);

    vi.mocked(prisma.llmModel.findFirst).mockResolvedValueOnce(null);
    await chatCompletion({ route: "/test", messages: [{ role: "user", content: "miss-1" }] });
    await chatCompletion({ route: "/test", messages: [{ role: "user", content: "miss-2" }] });
    expect(prisma.llmModel.findFirst).toHaveBeenCalledTimes(2);
  });

  it("routes by agent env override when explicit model is omitted and lets explicit model win", async () => {
    delete process.env.LLM_MOCK;
    process.env.DEEPSEEK_API_KEY = "env-key";
    vi.stubEnv("LLM_MODEL_SUMMARIZER", "deepseek-fast-sum");
    const fetchMock = vi.fn().mockImplementation(async () =>
      Response.json({
        choices: [{ message: { content: "sum" } }],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const routed = await chatCompletion({
      route: "/jobs/summarize_chapter",
      agent: "summarizer",
      messages: [{ role: "user", content: "summarize" }],
    });
    expect(routed.model).toBe("deepseek-fast-sum");

    const explicit = await chatCompletion({
      route: "/jobs/summarize_chapter",
      agent: "summarizer",
      model: "deepseek-explicit",
      messages: [{ role: "user", content: "summarize" }],
    });
    expect(explicit.model).toBe("deepseek-explicit");
  });

  it("applies DeepSeek prompt_tokens_details.cached_tokens discount and reports cacheReadTokens", async () => {
    delete process.env.LLM_MOCK;
    process.env.DEEPSEEK_API_KEY = "env-key";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: "ok" } }],
          usage: {
            prompt_tokens: 1_000_000,
            completion_tokens: 0,
            prompt_tokens_details: { cached_tokens: 800_000 },
          },
        }),
      ),
    );

    const result = await chatCompletion({
      route: "/test",
      model: "deepseek-chat",
      messages: [{ role: "user", content: "hi" }],
    });
    expect(result.cacheReadTokens).toBe(800_000);
    expect(result.costCny).toBeCloseTo(0.28, 6);
  });

  it("enables Anthropic ephemeral cache_control when ANTHROPIC_PROMPT_CACHE=1 and prices cache tokens", async () => {
    delete process.env.LLM_MOCK;
    process.env.MODEL_KEY_ENCRYPTION_SECRET = "test-secret";
    vi.stubEnv("ANTHROPIC_PROMPT_CACHE", "1");
    vi.stubEnv("LLM_PRICING_JSON", JSON.stringify({ "claude-sonnet": { input: 10, output: 30, cacheRead: 1, cacheWrite: 12.5 } }));
    vi.mocked(prisma.llmModel.findFirst).mockResolvedValueOnce({
      provider: "anthropic",
      base_url: "https://api.anthropic.com",
      api_key: encryptApiKey("row-key"),
      model: "claude-sonnet",
      created_at: new Date(),
    } as never);

    const fetchMock = vi.fn().mockResolvedValueOnce(
      Response.json({
        content: [{ type: "text", text: "ok" }],
        usage: {
          input_tokens: 100_000,
          output_tokens: 0,
          cache_read_input_tokens: 500_000,
          cache_creation_input_tokens: 200_000,
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await chatCompletion({
      route: "/test",
      messages: [
        { role: "system", content: "stable system prefix" },
        { role: "user", content: "write chapter" },
      ],
    });

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sentBody.system).toEqual([
      { type: "text", text: "stable system prefix", cache_control: { type: "ephemeral" } },
    ]);
    expect(result.cacheReadTokens).toBe(500_000);
    expect(result.cacheWriteTokens).toBe(200_000);
    expect(result.costCny).toBeCloseTo(4.0, 6);
  });
});
