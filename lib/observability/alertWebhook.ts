import { createHmac } from "node:crypto";
import { errorMessage, logWarn } from "@/lib/observability/logger";

export type GenerationAlertKind = "review" | "failed" | "budget" | "stalled" | "completed";

export type AlertWebhookFormat = "json" | "feishu" | "slack";

export interface GenerationAlertWebhookEvent {
  runId: string;
  novelId: string;
  novelTitle: string | null;
  kind: GenerationAlertKind;
  message: string;
  status: string;
  pauseReason: string | null;
  currentChapter: number;
  totalChapters: number;
  occurredAt: string;
}

const DEFAULT_WEBHOOK_TIMEOUT_MS = 5000;
const MIN_WEBHOOK_TIMEOUT_MS = 1000;
const MAX_WEBHOOK_TIMEOUT_MS = 15000;

function resolveAlertWebhookFormat(): AlertWebhookFormat {
  const raw = process.env.ALERT_WEBHOOK_FORMAT?.trim().toLowerCase();
  if (raw === "feishu" || raw === "slack" || raw === "json") return raw;
  return "json";
}

function resolveAlertWebhookTimeoutMs(): number {
  const raw = Number(process.env.ALERT_WEBHOOK_TIMEOUT_MS ?? DEFAULT_WEBHOOK_TIMEOUT_MS);
  if (!Number.isFinite(raw)) return DEFAULT_WEBHOOK_TIMEOUT_MS;
  return Math.max(MIN_WEBHOOK_TIMEOUT_MS, Math.min(MAX_WEBHOOK_TIMEOUT_MS, raw));
}

function isKindAllowed(kind: GenerationAlertKind): boolean {
  const raw = process.env.ALERT_WEBHOOK_KINDS?.trim();
  if (!raw) return true;
  const allowed = raw.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
  return allowed.length === 0 || allowed.includes(kind);
}

/** Format an alert event into a provider-specific JSON payload. */
export function formatAlertWebhookBody(
  event: GenerationAlertWebhookEvent,
  format: AlertWebhookFormat,
): Record<string, unknown> {
  const novelLabel = event.novelTitle ? `《${event.novelTitle}》` : event.novelId;
  const stateLabel = event.pauseReason ? `${event.status}:${event.pauseReason}` : event.status;
  const summaryText = `[AI Novel][${event.kind.toUpperCase()}] ${novelLabel} (Ch ${event.currentChapter}/${event.totalChapters}, ${stateLabel}) - ${event.message} [run=${event.runId}]`;

  if (format === "feishu") {
    return {
      msg_type: "text",
      content: { text: summaryText },
    };
  }
  if (format === "slack") {
    return { text: summaryText };
  }
  return {
    event: "generation.alert",
    ...event,
  };
}

/** Sign the raw serialized request body using HMAC-SHA256. */
export function signAlertWebhookBody(rawBody: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

/**
 * Best-effort outbound webhook delivery for newly triggered or re-opened
 * generation alerts. Strictly fail-open: network/HTTP failures log warnings
 * without blocking alert reconciliation.
 */
export async function sendGenerationAlertWebhook(event: GenerationAlertWebhookEvent): Promise<boolean> {
  const rawUrl = process.env.ALERT_WEBHOOK_URL?.trim();
  if (!rawUrl) return false;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    logWarn("alerts.webhook_invalid_url", { run_id: event.runId, kind: event.kind });
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    logWarn("alerts.webhook_invalid_url", { run_id: event.runId, kind: event.kind });
    return false;
  }

  if (!isKindAllowed(event.kind)) return false;

  const format = resolveAlertWebhookFormat();
  const timeoutMs = resolveAlertWebhookTimeoutMs();
  const rawBody = JSON.stringify(formatAlertWebhookBody(event, format));
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "user-agent": "ai-novel-alerts/1.0",
  };
  const secret = process.env.ALERT_WEBHOOK_SECRET?.trim();
  if (secret) {
    headers["x-alert-signature"] = signAlertWebhookBody(rawBody, secret);
  }

  try {
    const res = await fetch(parsed.toString(), {
      method: "POST",
      headers,
      body: rawBody,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      logWarn("alerts.webhook_failed", {
        run_id: event.runId,
        novel_id: event.novelId,
        kind: event.kind,
        status: res.status,
      });
      return false;
    }
    return true;
  } catch (err) {
    logWarn("alerts.webhook_error", {
      run_id: event.runId,
      novel_id: event.novelId,
      kind: event.kind,
      error: errorMessage(err),
    });
    return false;
  }
}
