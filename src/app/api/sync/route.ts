import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { runSyncWithNotifications } from "@/lib/sync/auto-scheduler";
import type { SyncMode } from "@/lib/sync/openrouter";

function timingSafeBearerMatch(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = Buffer.from(authHeader.slice("Bearer ".length));
  const expected = Buffer.from(expectedSecret);
  if (provided.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(provided, expected);
}

function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isProd = process.env.NODE_ENV === "production";

  if (!cronSecret || cronSecret === "change-me-in-production") {
    // Fail closed in production; allow local development without CRON_SECRET
    return !isProd;
  }

  return timingSafeBearerMatch(request.headers.get("authorization"), cronSecret);
}

async function handleSync(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawMode = searchParams.get("mode");
    const mode: SyncMode = rawMode === "models-only" ? "models-only" : "full";

    const report = await runSyncWithNotifications({ mode });
    const openrouter = report.results.find(
      (r) => r.source === "OPENROUTER" || r.source === "OPENROUTER_WATCHER"
    );

    const ok = openrouter?.status === "SUCCESS";

    // Return a non-2xx status on failure so cron monitors don't record it as successful
    return NextResponse.json(
      {
        ok,
        mode: report.mode,
        results: report.results,
        clickup: report.clickup,
      },
      { status: ok ? 200 : 500 }
    );
  } catch (err) {
    console.error("[/api/sync] Sync failed:", err);
    return NextResponse.json({ error: "Sync execution failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return handleSync(request);
}

export async function GET(request: Request) {
  return handleSync(request);
}
