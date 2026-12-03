import { PrismaClient } from "@prisma/client";
import { logError } from "./observability/logger";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  const client = new PrismaClient({
    log: [
      { level: "error", emit: "event" },
      ...(process.env.NODE_ENV === "development" ? ["warn" as const] : []),
    ],
  });
  client.$on("error", ({ target, message }) => {
    // PostgreSQL may include the failed row, including the manuscript, in DETAIL.
    if (target.startsWith("judgeSnapshot.")) {
      logError("db.judge_snapshot_error", { operation: target });
      return;
    }
    console.log("prisma:error", message);
  });
  return client;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
