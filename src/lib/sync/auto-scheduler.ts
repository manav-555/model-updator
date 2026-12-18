import { prisma, waitForDatabase } from "@/lib/prisma";
import {
  notifyPendingClickUpEvents,
  type ClickUpNotifyResult,
} from "@/lib/notifications/clickup";
import {
  syncOpenRouterModels,
  type SyncMode,
  type SyncResult,
} from "./openrouter";
import { syncDirectProvider } from "./direct-providers";
import { syncDeprecations } from "./deprecations";

const STALE_HOURS = 12;
const CHECK_INTERVAL_MS = 20 * 60 * 1000; // Check every 20 minutes on persistent Node servers

export interface FullSyncReport {
  mode: SyncMode;
  results: SyncResult[];
  clickup: ClickUpNotifyResult;
}

const globalForScheduler = globalThis as unknown as {
  __modelPulseSchedulerStarted?: boolean;
  __modelPulseSyncPromise?: Promise<FullSyncReport> | null;
};

export interface RunSyncOptions {
  mode?: SyncMode;
  skipBrowserProviders?: boolean;
  skipClickUp?: boolean;
}

export async function runSyncWithNotifications(
  options: RunSyncOptions = {}
): Promise<FullSyncReport> {
  if (globalForScheduler.__modelPulseSyncPromise) {
    return globalForScheduler.__modelPulseSyncPromise;
  }

  const mode: SyncMode = options.mode ?? "full";
  const skipBrowserProviders =
    options.skipBrowserProviders ?? process.env.VERCEL === "1";

  const promise = (async (): Promise<FullSyncReport> => {
    try {
      await waitForDatabase();

      const results: SyncResult[] = [];
      const openrouter = await syncOpenRouterModels({ mode });
      const { expirations, ...openrouterSummary } = openrouter;
      results.push(openrouterSummary);

      if (mode === "full") {
        if (skipBrowserProviders) {
          const openai = await syncDirectProvider("openai");
          results.push(openai);
        } else {
          const [openai, google] = await Promise.all([
            syncDirectProvider("openai"),
            syncDirectProvider("google"),
          ]);
          results.push(openai, google);
        }
      }

      const deprecations = await syncDeprecations(expirations);
      results.push(deprecations);

      const clickup: ClickUpNotifyResult = options.skipClickUp
        ? {
            sent: false,
            eventsCount: 0,
            skippedReason: "ClickUp notification skipped via option",
          }
        : await notifyPendingClickUpEvents();

      return { mode, results, clickup };
    } finally {
      globalForScheduler.__modelPulseSyncPromise = null;
    }
  })();

  globalForScheduler.__modelPulseSyncPromise = promise;
  return promise;
}

export async function runFullSync(): Promise<SyncResult[]> {
  const report = await runSyncWithNotifications({ mode: "full" });
  return report.results;
}

export async function isSyncStale(maxAgeHours = STALE_HOURS): Promise<boolean> {
  try {
    const last = await prisma.syncLog.findFirst({
      where: { source: "OPENROUTER", status: "SUCCESS" },
      orderBy: { ranAt: "desc" },
    });
    if (!last) return true;

    const ageMs = Date.now() - last.ranAt.getTime();
    return ageMs >= maxAgeHours * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export async function syncIfStale(): Promise<boolean> {
  const stale = await isSyncStale();
  if (stale) {
    await runSyncWithNotifications({ mode: "full" });
    return true;
  }
  // Even when 12h pricing isn't stale, check for newly launched models
  await runSyncWithNotifications({ mode: "models-only" });
  return false;
}

export function startBackgroundScheduler(): void {
  if (process.env.VERCEL === "1") return;
  if (globalForScheduler.__modelPulseSchedulerStarted) return;
  globalForScheduler.__modelPulseSchedulerStarted = true;

  const bootTimer = setTimeout(() => {
    syncIfStale().catch((err) => {
      console.error("[ModelPulse Auto-Sync] Startup check failed:", err);
    });
  }, 5000);
  bootTimer.unref?.();

  const interval = setInterval(() => {
    syncIfStale().catch((err) => {
      console.error("[ModelPulse Auto-Sync] Periodic check failed:", err);
    });
  }, CHECK_INTERVAL_MS);
  interval.unref?.();
}
