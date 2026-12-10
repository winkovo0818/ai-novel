import { afterEach, describe, expect, it } from "vitest";
import {
  kickInProcessWorker,
  shouldStartInProcessWorker,
  startInProcessWorker,
  stopInProcessWorker,
} from "./inProcessWorker";

afterEach(() => {
  stopInProcessWorker();
});

describe("shouldStartInProcessWorker", () => {
  it("allows Node.js single-instance runtime by default", () => {
    expect(
      shouldStartInProcessWorker({
        NODE_ENV: "production",
        NEXT_RUNTIME: "nodejs",
      }),
    ).toBe(true);
  });

  it("disables inside Edge, build phase, tests, Vercel, or external-worker mode", () => {
    expect(shouldStartInProcessWorker({ NODE_ENV: "production", NEXT_RUNTIME: "edge" })).toBe(false);
    expect(
      shouldStartInProcessWorker({ NODE_ENV: "production", NEXT_RUNTIME: "nodejs", NEXT_PHASE: "phase-production-build" }),
    ).toBe(false);
    expect(shouldStartInProcessWorker({ NODE_ENV: "test", NEXT_RUNTIME: "nodejs" })).toBe(false);
    expect(shouldStartInProcessWorker({ NODE_ENV: "production", NEXT_RUNTIME: "nodejs", VITEST: "true" })).toBe(false);
    expect(shouldStartInProcessWorker({ NODE_ENV: "production", NEXT_RUNTIME: "nodejs", VERCEL: "1" })).toBe(false);
    expect(
      shouldStartInProcessWorker({ NODE_ENV: "production", NEXT_RUNTIME: "nodejs", JOBS_EXTERNAL_WORKER: "1" }),
    ).toBe(false);
    expect(
      shouldStartInProcessWorker({ NODE_ENV: "production", NEXT_RUNTIME: "nodejs", JOBS_INPROCESS_WORKER: "0" }),
    ).toBe(false);
  });
});

describe("inProcessWorker lifecycle", () => {
  it("starts idempotently when eligible and does not duplicate timers", () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: "production", NEXT_RUNTIME: "nodejs" };
    expect(startInProcessWorker(env)).toBe(true);
    expect(startInProcessWorker(env)).toBe(false);
    expect(kickInProcessWorker(env)).toBe(true);
  });

  it("no-ops in Vitest default environment", () => {
    expect(kickInProcessWorker()).toBe(false);
  });
});
