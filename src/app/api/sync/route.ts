import { NextResponse } from "next/server";
import { runSyncWithNotifications } from "@/lib/sync/auto-scheduler";
import type { SyncMode } from "@/lib/sync/openrouter";

function isSameOriginBrowserPost(request: Request): boolean {
  if (request.method !== "POST") return false;

  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "same-origin") return true;

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || cronSecret === "change-me-in-production") {
    return true;
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  // Allow the dashboard's same-origin "Sync Now" POST trigger
  if (isSameOriginBrowserPost(request)) {
    return true;
  }

  return false;
}

async function handleSync(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawMode = searchParams.get("mode");
  const mode: SyncMode = rawMode === "models-only" ? "models-only" : "full";

  const report = await runSyncWithNotifications({ mode });
  const openrouter = report.results.find(
    (r) => r.source === "OPENROUTER" || r.source === "OPENROUTER_WATCHER"
  );

  return NextResponse.json({
    ok: openrouter?.status === "SUCCESS",
    mode: report.mode,
    results: report.results,
    clickup: report.clickup,
  });
}

export async function POST(request: Request) {
  return handleSync(request);
}

export async function GET(request: Request) {
  return handleSync(request);
}
