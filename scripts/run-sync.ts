import fs from "node:fs";
import path from "node:path";

function loadLocalEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed
      .slice(eqIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

async function main(): Promise<void> {
  loadLocalEnvIfPresent();

  const args = process.argv.slice(2);
  const modeArg = args.find((a) => a.startsWith("--mode="))?.split("=")[1];
  const mode = modeArg === "models-only" ? "models-only" : "full";
  const skipClickUp = args.includes("--skip-clickup");

  console.log(`[ModelPulse CLI] Starting sync (mode=${mode}, skipClickUp=${skipClickUp})...`);

  const { runSyncWithNotifications } = await import("../src/lib/sync/auto-scheduler");
  const { prisma } = await import("../src/lib/prisma");

  try {
    const report = await runSyncWithNotifications({
      mode,
      skipBrowserProviders: false,
      skipClickUp,
    });

    console.log("[ModelPulse CLI] Sync report:");
    console.log(JSON.stringify(report, null, 2));

    const openrouter = report.results.find(
      (r) => r.source === "OPENROUTER" || r.source === "OPENROUTER_WATCHER"
    );
    if (!openrouter || openrouter.status === "FAILED") {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[ModelPulse CLI] Fatal error:", err);
  process.exit(1);
});
