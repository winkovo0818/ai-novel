export const AGENT_MODEL_ROLES = [
  "writer",
  "critic",
  "judge",
  "state_updater",
  "summarizer",
  "planner",
  "moderation",
] as const;

export type AgentModelRole = (typeof AGENT_MODEL_ROLES)[number];
export type AgentModelOverrides = Partial<Record<AgentModelRole, string>>;

const AGENT_ROLE_ALIASES: Record<string, AgentModelRole> = {
  writer: "writer",
  critic: "critic",
  judge: "judge",
  state_updater: "state_updater",
  summarizer: "summarizer",
  planner: "planner",
  outline: "planner",
  outline_planner: "planner",
  volume_planner: "planner",
  outline_supplement: "planner",
  moderation: "moderation",
};

/** Normalize raw agent tags (e.g. "outline_planner") into canonical routing roles. */
export function normalizeAgentModelRole(agent?: string): AgentModelRole | undefined {
  if (!agent) return undefined;
  return AGENT_ROLE_ALIASES[agent.trim().toLowerCase()];
}

/**
 * Resolve optional model override from environment variables:
 * 1. `LLM_MODEL_<ROLE>` (e.g. `LLM_MODEL_SUMMARIZER`)
 * 2. `LLM_AGENT_MODELS_JSON` JSON map keyed by role or raw agent name
 */
export function resolveAgentEnvModel(agent?: string): string | undefined {
  const role = normalizeAgentModelRole(agent);
  if (!role) return undefined;

  const direct = process.env[`LLM_MODEL_${role.toUpperCase()}`]?.trim();
  if (direct) return direct;

  const rawMap = process.env.LLM_AGENT_MODELS_JSON?.trim();
  if (!rawMap) return undefined;

  try {
    const parsed: unknown = JSON.parse(rawMap);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const record = parsed as Record<string, unknown>;
    const candidate = record[role] ?? (agent ? record[agent.trim()] : undefined);
    return typeof candidate === "string" && candidate.trim() ? candidate.trim() : undefined;
  } catch {
    return undefined;
  }
}

/** Resolve the model configured for a serial-generation role, falling back to run-level model. */
export function resolveRunAgentModel(
  policy: { model?: string; agent_models?: AgentModelOverrides },
  role: AgentModelRole,
): string | undefined {
  const roleModel = policy.agent_models?.[role]?.trim();
  if (roleModel) return roleModel;
  const runModel = policy.model?.trim();
  return runModel || undefined;
}
