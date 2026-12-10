import { isRateLimited } from "@/lib/auth/rateLimit";
import { getRequiredUserId } from "@/lib/auth/session";
import { AutopilotLaunchSchema, startAutopilotNovel } from "@/lib/agent/autopilot";
import { jsonError, jsonOk } from "@/lib/http/json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ROUTE = "/api/novels/autopilot";

export async function POST(request: Request) {
  let userId: string;
  try {
    userId = await getRequiredUserId();
  } catch {
    return jsonError("UNAUTHORIZED", "Login required", false, 401);
  }

  if (await isRateLimited(userId, ROUTE)) {
    return jsonError("RATE_LIMITED", "请求过于频繁，请稍后再试", false, 429);
  }

  const body = await request.json().catch(() => null);
  const parsed = AutopilotLaunchSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return jsonError("INVALID_INPUT", firstIssue?.message ?? "Invalid autopilot launch input", false, 400);
  }

  try {
    const result = await startAutopilotNovel(userId, parsed.data);
    return jsonOk(result, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to launch autopilot novel";
    return jsonError("INTERNAL", message, true, 500);
  }
}
