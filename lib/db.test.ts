import type { Prisma } from "@prisma/client";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  on: vi.fn<(type: string, handler: (event: Prisma.LogEvent) => void) => void>(),
  options: vi.fn(),
}));
vi.mock("@prisma/client", () => ({
  PrismaClient: class {
    $on = mocks.on;
    constructor(options: unknown) { mocks.options(options); }
  },
}));

afterEach(() => { vi.restoreAllMocks(); });

it("redacts the database detail for snapshot operations while retaining other model diagnostics", async () => {
  await import("./db");
  expect(mocks.options).toHaveBeenCalledWith({ log: [{ level: "error", emit: "event" }] });
  const [kind, handleError] = mocks.on.mock.calls[0];
  expect(kind).toBe("error");

  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const stdout = vi.spyOn(console, "log").mockImplementation(() => {});
  const event = { timestamp: new Date(), message: "Failing row contains (synthetic manuscript)" };
  for (const target of ["judgeSnapshot.create", "judgeSnapshot.update"]) {
    handleError({ ...event, target });
    const record = JSON.parse(error.mock.lastCall![0]);
    expect(record.event).toBe("db.judge_snapshot_error");
    expect(record.operation).toBe(target);
    expect(JSON.stringify(record)).not.toContain(event.message);
  }
  expect(stdout).not.toHaveBeenCalled();
  handleError({ ...event, target: "novel.update" });
  expect(stdout).toHaveBeenCalledWith("prisma:error", event.message);
});
