import { reconcileGenerationAlerts } from "@/lib/agent/generationAlerts";
import { reconcileGenerationRuns } from "@/lib/agent/generationScheduling";
import { wakeScheduledGenerationRuns } from "@/lib/agent/generationWake";
import { errorMessage, logInfo, logWarn } from "@/lib/observability/logger";
import { runNextJob, sweepStaleRunningJobs } from "./queue";

const DEFAULT_POLL_MS = 2_000;
const DEFAULT_SWEEP_MS = 60_000;
const DEFAULT_CONCURRENCY = 2;

interface WorkerGlobalState {
  started: boolean;
  draining: boolean;
  kickQueued: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  lastSweepAt: number;
}

const GLOBAL_KEY = "__inkweftInProcessWorkerState" as const;

type GlobalWithWorker = typeof globalThis & {
  [GLOBAL_KEY]?: WorkerGlobalState;
};

function getState(): WorkerGlobalState {
  const g = globalThis as GlobalWithWorker;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = {
      started: false,
      draining: false,
      kickQueued: false,
      timer: null,
      lastSweepAt: 0,
    };
  }
  return g[GLOBAL_KEY]!;
}

function numberFromEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(raw)));
}

function isTruthyFlag(value: string | undefined): boolean {
  return ["1", "true", "yes"].includes((value ?? "").trim().toLowerCase());
}

function isFalsyFlag(value: string | undefined): boolean {
  return ["0", "false", "no"].includes((value ?? "").trim().toLowerCase());
}

/**
 * Built-in single-node worker startup guard.
 * Enabled automatically in Node.js server runtime (`next dev` / `next start`),
 * disabled in Edge, tests, Vercel serverless, and when an external worker takes over
 * (`JOBS_EXTERNAL_WORKER=1` or `JOBS_INPROCESS_WORKER=0`).
 */
export function shouldStartInProcessWorker(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NEXT_RUNTIME && env.NEXT_RUNTIME !== "nodejs") return false;
  if (env.NEXT_PHASE === "phase-production-build") return false;
  if (env.NODE_ENV === "test" || Boolean(env.VITEST)) return false;
  if (Boolean(env.VERCEL)) return false;
  if (isTruthyFlag(env.JOBS_EXTERNAL_WORKER)) return false;
  if (isFalsyFlag(env.JOBS_INPROCESS_WORKER)) return false;
  return true;
}

async function runMaintenanceSweep(): Promise<void> {
  try {
    const swept = await sweepStaleRunningJobs();
    if (swept > 0) logWarn("jobs.inprocess_swept_stale", { swept });
    await wakeScheduledGenerationRuns();
    const repaired = await reconcileGenerationRuns();
    if (repaired > 0) logWarn("jobs.inprocess_reconciled_runs", { repaired });
    await reconcileGenerationAlerts();
  } catch (error) {
    logWarn("jobs.inprocess_sweep_failed", { error: errorMessage(error) });
  }
}

async function drainOnce(): Promise<void> {
  const state = getState();
  if (!state.started) return;
  if (state.draining) {
    state.kickQueued = true;
    return;
  }

  state.draining = true;
  const pollMs = numberFromEnv("JOBS_WORKER_POLL_MS", DEFAULT_POLL_MS, 250, 30_000);
  const sweepMs = numberFromEnv("JOBS_WORKER_SWEEP_MS", DEFAULT_SWEEP_MS, 5_000, 300_000);
  const concurrency = numberFromEnv("JOBS_WORKER_CONCURRENCY", DEFAULT_CONCURRENCY, 1, 6);

  try {
    await import("./handlers");

    const now = Date.now();
    if (now - state.lastSweepAt >= sweepMs) {
      state.lastSweepAt = now;
      await runMaintenanceSweep();
    }

    let ranAnyJob = false;
    while (state.started) {
      const batch = await Promise.all(
        Array.from({ length: concurrency }, () =>
          runNextJob({ status: "pending" }).catch((error) => {
            logWarn("jobs.inprocess_job_tick_failed", { error: errorMessage(error) });
            return null;
          }),
        ),
      );
      if (batch.every((result) => result === null)) break;
      ranAnyJob = true;
    }

    if (ranAnyJob) {
      await reconcileGenerationAlerts().catch((error) => {
        logWarn("jobs.inprocess_alert_reconcile_failed", { error: errorMessage(error) });
      });
    }
  } catch (error) {
    logWarn("jobs.inprocess_drain_failed", { error: errorMessage(error) });
  } finally {
    state.draining = false;
    if (state.started) {
      const delay = state.kickQueued ? 0 : pollMs;
      state.kickQueued = false;
      scheduleNextTick(delay);
    }
  }
}

function scheduleNextTick(delayMs: number): void {
  const state = getState();
  if (!state.started) return;
  if (state.timer) clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    state.timer = null;
    void drainOnce();
  }, Math.max(0, delayMs));
  state.timer.unref?.();
}

/** Start the singleton in-process background worker loop if eligible. */
export function startInProcessWorker(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!shouldStartInProcessWorker(env)) return false;
  const state = getState();
  if (state.started) return false;
  state.started = true;
  state.lastSweepAt = 0;
  logInfo("jobs.inprocess_started", {
    poll_ms: numberFromEnv("JOBS_WORKER_POLL_MS", DEFAULT_POLL_MS, 250, 30_000),
    concurrency: numberFromEnv("JOBS_WORKER_CONCURRENCY", DEFAULT_CONCURRENCY, 1, 6),
  });
  scheduleNextTick(10);
  return true;
}

/** Wake the in-process worker immediately after enqueueing new jobs from an API route. */
export function kickInProcessWorker(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!shouldStartInProcessWorker(env)) return false;
  const state = getState();
  if (!state.started) return startInProcessWorker(env);
  if (state.draining) {
    state.kickQueued = true;
    return true;
  }
  scheduleNextTick(10);
  return true;
}

/** Stop the in-process worker timer (primarily used by tests and graceful shutdown). */
export function stopInProcessWorker(): void {
  const state = getState();
  state.started = false;
  state.kickQueued = false;
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
}
