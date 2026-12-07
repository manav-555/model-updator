import { prisma } from "@/lib/prisma";
import type { SyncResult } from "./openrouter";

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseFirstDollar(raw?: string): number | null {
  if (!raw || raw.trim() === "-") return null;
  const match = raw.replace(/,/g, "").match(/\$([0-9]+(?:\.[0-9]+)?)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

function normalizeModelKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(pucho.*?\)/gi, "")
    .replace(/\[pucho.*?\]/gi, "")
    .replace(/\[nano banana\]/gi, "")
    .replace(/open\s*ai/gi, "")
    .replace(/gemini\//gi, "")
    .replace(/models\//gi, "")
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-|-$/g, "");
}

interface ExtractedPrice {
  input: number;
  output: number;
  cacheRead: number | null;
}

function parseOpenAIMarkdown(md: string): Map<string, ExtractedPrice> {
  const map = new Map<string, ExtractedPrice>();
  const lines = md.split(/\r?\n/);

  let headers: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) {
      headers = [];
      continue;
    }

    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());

    if (cells.length < 2) continue;
    if (cells.every((c) => /^[-:]+$/.test(c))) continue;

    // Header row
    if (cells[0].toLowerCase() === "model") {
      headers = cells.map((h) => h.toLowerCase());
      continue;
    }

    if (headers.length === 0) continue;

    const rawModel = cells[0];
    const key = normalizeModelKey(rawModel);
    if (!key) continue;

    const existing = map.get(key) ?? { input: 0, output: 0, cacheRead: null };

    // Handle multi-row modality tables (e.g. gpt-4o-mini-tts has Audio row & Text row; gpt-image-2 has Image & Text)
    const modalityCol = headers.findIndex((h) => h === "modality" || h === "type" || h === "use case");
    const modality = modalityCol >= 0 ? cells[modalityCol]?.toLowerCase() ?? "" : "";

    const inputIdx = headers.findIndex((h) => h === "input" || h === "short context input");
    const outputIdx = headers.findIndex((h) => h === "output" || h === "short context output");
    const cacheIdx = headers.findIndex((h) => h.includes("cached"));
    const costIdx = headers.findIndex((h) => h.includes("cost") || h.includes("price"));

    const inVal = inputIdx >= 0 ? parseFirstDollar(cells[inputIdx]) : null;
    const outVal = outputIdx >= 0 ? parseFirstDollar(cells[outputIdx]) : null;
    const cacheVal = cacheIdx >= 0 ? parseFirstDollar(cells[cacheIdx]) : null;
    const costVal = costIdx >= 0 ? parseFirstDollar(cells[costIdx]) : null;

    // For transcription/TTS per-minute or per-1M-char rows where input/output are "-"
    if (inVal !== null && (existing.input === 0 || modality === "text" || modality === "image")) {
      existing.input = inVal;
    } else if (existing.input === 0 && costVal !== null) {
      existing.input = costVal;
    }

    if (outVal !== null && (existing.output === 0 || modality === "audio" || modality === "image")) {
      existing.output = outVal;
    }

    if (cacheVal !== null && existing.cacheRead === null) {
      existing.cacheRead = cacheVal;
    }

    if (existing.input > 0 || existing.output > 0) {
      map.set(key, existing);
    }
  }

  // Alias Whisper -> whisper-1
  const whisper = map.get("whisper");
  if (whisper && !map.has("whisper-1")) {
    map.set("whisper-1", whisper);
  }

  return map;
}

function calcPctChange(oldVal: number, newVal: number): number {
  if (oldVal <= 0) return newVal > 0 ? 100 : 0;
  return Math.round(((newVal - oldVal) / oldVal) * 10000) / 100;
}

async function launchHeadlessChromium() {
  const { chromium } = await import("playwright");
  if (process.platform === "win32" && !process.env.CI) {
    try {
      return await chromium.launch({ headless: true });
    } catch {
      return await chromium.launch({ channel: "msedge", headless: true });
    }
  }
  return await chromium.launch({ headless: true });
}

async function scrapeGoogleAIStudio(): Promise<Map<string, ExtractedPrice>> {
  const browser = await launchHeadlessChromium();
  const map = new Map<string, ExtractedPrice>();

  try {
    const page = await browser.newPage();
    await page.goto("https://aistudio.google.com/docs/pricing", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await page.waitForSelector("table", { timeout: 20000 });

    const text = await page.evaluate(() => document.body.innerText);
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let currentModelKey: string | null = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (/^(gemini|veo|imagen)-[0-9a-z.\-_]+$/i.test(line)) {
        currentModelKey = normalizeModelKey(line);
        if (!map.has(currentModelKey)) {
          map.set(currentModelKey, { input: 0, output: 0, cacheRead: null });
        }
        continue;
      }

      if (!currentModelKey) continue;
      const entry = map.get(currentModelKey)!;

      if (/^Input price/i.test(line)) {
        const val = parseFirstDollar(line);
        if (val !== null && entry.input === 0) entry.input = val;
      } else if (/^Output price/i.test(line)) {
        const val = parseFirstDollar(line);
        if (val !== null && entry.output === 0) entry.output = val;
      } else if (/^Context caching price/i.test(line)) {
        const val = parseFirstDollar(line);
        if (val !== null && entry.cacheRead === null) entry.cacheRead = val;
      } else if (/^Text output is priced at/i.test(line)) {
        const val = parseFirstDollar(line);
        if (val !== null && entry.output === 0) entry.output = val;
      }
    }
  } finally {
    await browser.close();
  }

  return map;
}

async function applyPricesToTrackedModels(
  provider: "openai" | "google",
  source: "OPENAI" | "GOOGLE",
  priceMap: Map<string, ExtractedPrice>
): Promise<{ processed: number; changes: number }> {
  const today = getTodayDateString();
  const tracked = await prisma.model.findMany({
    where: { provider },
  });

  let processed = 0;
  let changes = 0;

  for (const model of tracked) {
    // Only overwrite models that don't have a live OpenRouter ID (or currently have 0 price)
    if (model.openrouterId && Number(model.latestInput) > 0) continue;

    const key = normalizeModelKey(model.name);
    let matched = priceMap.get(key);

    if (!matched) {
      for (const [k, v] of priceMap.entries()) {
        if (key === k || key.includes(k) || k.includes(key)) {
          matched = v;
          break;
        }
      }
    }

    if (!matched || (matched.input === 0 && matched.output === 0)) continue;

    const prevIn = Number(model.latestInput);
    const prevOut = Number(model.latestOutput);
    const hasPriorPrice = prevIn > 0 || prevOut > 0;
    const inChanged = hasPriorPrice && matched.input > 0 && Math.abs(prevIn - matched.input) > 0.000001;
    const outChanged = hasPriorPrice && matched.output > 0 && Math.abs(prevOut - matched.output) > 0.000001;

    let change24hPct = Number(model.change24hPct);

    if (inChanged || outChanged) {
      changes++;
      const pct = inChanged
        ? calcPctChange(prevIn, matched.input)
        : calcPctChange(prevOut, matched.output);
      change24hPct = pct;

      const eventType = pct < 0 ? "PRICE_DROP" : "PRICE_HIKE";
      const field = inChanged ? "input" : "output";
      const oldVal = inChanged ? prevIn : prevOut;
      const newVal = inChanged ? matched.input : matched.output;

      await prisma.marketEvent.create({
        data: {
          modelId: model.id,
          type: eventType,
          field,
          oldValue: oldVal,
          newValue: newVal,
          pctChange: pct,
          summary: `${model.name} ${field} ${pct < 0 ? "dropped" : "increased"} ${Math.abs(pct).toFixed(1)}% ($${oldVal.toFixed(2)} → $${newVal.toFixed(2)})`,
        },
      });
    }

    await prisma.model.update({
      where: { id: model.id },
      data: {
        source,
        latestInput: matched.input,
        latestOutput: matched.output,
        latestCacheRead: matched.cacheRead,
        change24hPct,
      },
    });

    await prisma.priceSnapshot.upsert({
      where: {
        modelId_source_recordedDate: {
          modelId: model.id,
          source,
          recordedDate: today,
        },
      },
      update: {
        inputPrice: matched.input,
        outputPrice: matched.output,
        cacheReadPrice: matched.cacheRead,
      },
      create: {
        modelId: model.id,
        source,
        inputPrice: matched.input,
        outputPrice: matched.output,
        cacheReadPrice: matched.cacheRead,
        recordedDate: today,
      },
    });

    processed++;
  }

  return { processed, changes };
}

export async function syncDirectProvider(
  provider: "openai" | "google"
): Promise<SyncResult> {
  const source = provider === "openai" ? "OPENAI" : "GOOGLE";

  try {
    let priceMap: Map<string, ExtractedPrice>;

    if (provider === "openai") {
      const res = await fetch("https://developers.openai.com/api/docs/pricing.md", {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`OpenAI pricing.md returned HTTP ${res.status}`);
      const md = await res.text();
      priceMap = parseOpenAIMarkdown(md);
    } else {
      priceMap = await scrapeGoogleAIStudio();
    }

    const { processed, changes } = await applyPricesToTrackedModels(
      provider,
      source,
      priceMap
    );

    await prisma.syncLog.create({
      data: {
        source,
        status: processed > 0 ? "SUCCESS" : "PARTIAL",
        modelsProcessed: processed,
        newModelsCount: 0,
        priceChangesCount: changes,
        errorMessage:
          processed === 0
            ? `Parsed ${priceMap.size} entries but matched 0 tracked ${provider} models.`
            : null,
      },
    });

    return {
      source,
      status: processed > 0 ? "SUCCESS" : "PARTIAL",
      modelsProcessed: processed,
      newModelsCount: 0,
      priceChangesCount: changes,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : `Unknown ${source} sync error`;
    await prisma.syncLog.create({
      data: {
        source,
        status: "FAILED",
        modelsProcessed: 0,
        newModelsCount: 0,
        priceChangesCount: 0,
        errorMessage: message,
      },
    });
    return {
      source,
      status: "FAILED",
      modelsProcessed: 0,
      newModelsCount: 0,
      priceChangesCount: 0,
      errorMessage: message,
    };
  }
}
