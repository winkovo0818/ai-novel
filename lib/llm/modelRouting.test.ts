import { afterEach, describe, expect, it, vi } from "vitest";
import {
  normalizeAgentModelRole,
  resolveAgentEnvModel,
  resolveRunAgentModel,
} from "./modelRouting";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lib/llm/modelRouting", () => {
  it("normalizes known agent tags into canonical roles", () => {
    expect(normalizeAgentModelRole("writer")).toBe("writer");
    expect(normalizeAgentModelRole("critic")).toBe("critic");
    expect(normalizeAgentModelRole("judge")).toBe("judge");
    expect(normalizeAgentModelRole("state_updater")).toBe("state_updater");
    expect(normalizeAgentModelRole("summarizer")).toBe("summarizer");
    expect(normalizeAgentModelRole("outline_planner")).toBe("planner");
    expect(normalizeAgentModelRole("volume_planner")).toBe("planner");
    expect(normalizeAgentModelRole("outline")).toBe("planner");
    expect(normalizeAgentModelRole("moderation")).toBe("moderation");
    expect(normalizeAgentModelRole("unknown_agent")).toBeUndefined();
  });

  it("resolves env overrides with direct role var taking precedence over JSON map", () => {
    vi.stubEnv(
      "LLM_AGENT_MODELS_JSON",
      JSON.stringify({ writer: "json-writer", summarizer: "json-sum", planner: "json-plan" }),
    );
    vi.stubEnv("LLM_MODEL_SUMMARIZER", "env-summarizer");

    expect(resolveAgentEnvModel("summarizer")).toBe("env-summarizer");
    expect(resolveAgentEnvModel("writer")).toBe("json-writer");
    expect(resolveAgentEnvModel("outline_planner")).toBe("json-plan");
    expect(resolveAgentEnvModel("critic")).toBeUndefined();
  });

  it("ignores malformed LLM_AGENT_MODELS_JSON without throwing", () => {
    vi.stubEnv("LLM_AGENT_MODELS_JSON", "{invalid-json");
    expect(resolveAgentEnvModel("writer")).toBeUndefined();
  });

  it("resolves run-level role overrides and falls back to policy.model", () => {
    const policy = {
      model: "default-run-model",
      agent_models: {
        judge: "judge-strong",
        summarizer: "sum-fast",
      },
    };
    expect(resolveRunAgentModel(policy, "judge")).toBe("judge-strong");
    expect(resolveRunAgentModel(policy, "summarizer")).toBe("sum-fast");
    expect(resolveRunAgentModel(policy, "writer")).toBe("default-run-model");
    expect(resolveRunAgentModel({}, "writer")).toBeUndefined();
  });
});
