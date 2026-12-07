import { prisma } from "@/lib/prisma";
import type { SyncResult } from "./openrouter";

export const DEPRECATION_WINDOW_DAYS = 90;

const OPENAI_DEPRECATIONS_MD = "https://developers.openai.com/api/docs/deprecations.md";
const OPENAI_DEPRECATIONS_PAGE = "https://developers.openai.com/api/docs/deprecations";

const ANTHROPIC_DEPRECATIONS_MD =
  "https://platform.claude.com/docs/en/about-claude/model-deprecations.md";
const ANTHROPIC_DEPRECATIONS_PAGE =
  "https://platform.claude.com/docs/en/about-claude/model-deprecations";

const GOOGLE_DEPRECATIONS_MD = "https://ai.google.dev/gemini-api/docs/deprecations.md.txt";
const GOOGLE_DEPRECATIONS_PAGE = "https://ai.google.dev/gemini-api/docs/deprecations";

export interface DeprecationNotice {
  sunsetAt: Date | null;
  replacementModel: string | null;
  sourceUrl: string;
  sourceLabel: string;
  forceRetired?: boolean;
}

function cleanModelIdentifier(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\(pucho.*?\)/gi, "")
    .replace(/\[pucho.*?\]/gi, "")
    .replace(/\[nano banana\]/gi, "")
    .replace(/\(office tool calling\)/gi, "")
    .replace(/\(free\)/gi, "")
    .replace(/:free$/i, "")
    .replace(/:batch$/i, "")
    .replace(/^(openai|google|anthropic|mistralai|z-ai|deepseek|qwen|meta-llama|x-ai|minimax|models|gemini)\//i, "")
    .replace(/^open[\s_-]*ai[\s_-]+/i, "")
    .replace(/^anthropic[\s_-]+/i, "")
    .replace(/^google[\s_-]+/i, "")
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function claudeDotDashVariants(id: string): string[] {
  const variants = new Set<string>([id]);
  // e.g. claude-sonnet-4-5 <-> claude-sonnet-4.5
  variants.add(id.replace(/(claude-[a-z]+-\d)-(\d)\b/g, "$1.$2"));
  variants.add(id.replace(/(claude-[a-z]+-\d)\.(\d)\b/g, "$1-$2"));
  variants.add(id.replace(/(claude-\d)-(\d)-/g, "$1.$2-"));
  variants.add(id.replace(/(claude-\d)\.(\d)-/g, "$1-$2-"));
  return [...variants];
}

function parseLooseUtcDate(raw: string): Date | null {
  const cleaned = raw
    .replace(/\*\*/g, "")
    .replace(/^not sooner than\s+/i, "")
    .replace(/^effective\s+/i, "")
    .trim();

  if (
    !cleaned ||
    /^n\/a$/i.test(cleaned) ||
    /no shutdown date/i.test(cleaned) ||
    /to be announced/i.test(cleaned) ||
    /^tbd$/i.test(cleaned)
  ) {
    return null;
  }

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    const d = new Date(`${cleaned}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(`${cleaned} UTC`);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed;
  }
  return null;
}

function extractReplacementLabel(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || /^n\/a$/i.test(trimmed)) return null;

  const backtickMatches = [...trimmed.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
  if (backtickMatches.length > 0) {
    return backtickMatches[0];
  }

  const strippedLinks = trimmed.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
  if (!strippedLinks) return null;
  return strippedLinks.length > 80 ? `${strippedLinks.slice(0, 77)}...` : strippedLinks;
}

export function parseOpenAIDeprecationsMarkdown(md: string): Map<string, DeprecationNotice> {
  const map = new Map<string, DeprecationNotice>();
  const lines = md.split(/\r?\n/);

  let currentSection = "";
  let headers: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("## ")) {
      currentSection = trimmed.toLowerCase();
      headers = [];
      continue;
    }

    // Skip endpoint/feature deprecations (e.g. EU service_tier) so active base models aren't flagged
    const isModelSection =
      currentSection.includes("upcoming deprecations") ||
      currentSection.includes("past deprecations");
    if (!isModelSection) continue;

    if (!trimmed.startsWith("|")) {
      headers = [];
      continue;
    }

    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());

    if (cells.length < 3) continue;
    if (cells.every((c) => /^[-:\s]+$/.test(c))) continue;

    if (cells[0].toLowerCase().includes("shutdown date")) {
      headers = cells.map((h) => h.toLowerCase());
      continue;
    }
    if (headers.length === 0) continue;

    const sunsetAt = parseLooseUtcDate(cells[0]);
    if (!sunsetAt) continue;

    const affectedRaw = cells[1] ?? "";
    const statusColIdx = headers.findIndex((h) => h.includes("status"));
    const replacementColIdx = headers.findIndex((h) => h.includes("replacement"));

    const statusRaw = statusColIdx >= 0 ? (cells[statusColIdx] ?? "").toLowerCase() : "";
    const replacementRaw = replacementColIdx >= 0 ? (cells[replacementColIdx] ?? "") : "";
    const replacementModel = extractReplacementLabel(replacementRaw);

    const modelTokens = [...affectedRaw.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());

    for (const token of modelTokens) {
      if (token.startsWith("/")) continue; // Skip API paths like `/v1/engines`
      const key = cleanModelIdentifier(token);
      if (!key) continue;

      // Avoid letting historical context-variant rows (e.g. "(Codex models)") overwrite newer entries
      if (!map.has(key)) {
        map.set(key, {
          sunsetAt,
          replacementModel,
          sourceUrl: OPENAI_DEPRECATIONS_PAGE,
          sourceLabel: "OpenAI Docs",
          forceRetired:
            statusRaw.includes("shutdown") || currentSection.includes("past deprecations"),
        });
      }
    }
  }

  return map;
}

export function parseAnthropicDeprecationsMarkdown(md: string): Map<string, DeprecationNotice> {
  const map = new Map<string, DeprecationNotice>();
  const activeBaseKeys = new Set<string>();
  const pendingRows: Array<{
    rawModel: string;
    state: string;
    retirementCell: string;
  }> = [];

  for (const line of md.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;

    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());

    if (cells.length < 4) continue;
    if (cells.every((c) => /^[-:\s]+$/.test(c))) continue;
    if (cells[0].toLowerCase().includes("api model name")) continue;

    const rawModel = cells[0].replace(/`/g, "").trim();
    const state = cells[1].toLowerCase().trim();
    const retirementCell = cells[3].trim();

    const baseWithoutDate = cleanModelIdentifier(rawModel.replace(/-\d{8}$/, ""));

    if (state === "active") {
      for (const v of claudeDotDashVariants(baseWithoutDate)) {
        activeBaseKeys.add(v);
      }
      continue;
    }

    if (state === "deprecated" || state === "retired") {
      pendingRows.push({ rawModel, state, retirementCell });
    }
  }

  // Pick a sensible replacement suggestion from active Claude 5 / 4.x models
  const getClaudeReplacement = (id: string): string | null => {
    if (id.includes("opus")) return "claude-opus-4.8";
    if (id.includes("sonnet")) return "claude-sonnet-4.6";
    if (id.includes("haiku")) return "claude-haiku-4.5";
    return null;
  };

  for (const row of pendingRows) {
    const exactKey = cleanModelIdentifier(row.rawModel);
    const baseKey = cleanModelIdentifier(row.rawModel.replace(/-\d{8}$/, ""));
    const sunsetAt = parseLooseUtcDate(row.retirementCell);

    const notice: DeprecationNotice = {
      sunsetAt,
      replacementModel: getClaudeReplacement(exactKey),
      sourceUrl: ANTHROPIC_DEPRECATIONS_PAGE,
      sourceLabel: "Anthropic Docs",
      forceRetired: row.state === "retired",
    };

    for (const v of claudeDotDashVariants(exactKey)) {
      if (!map.has(v)) map.set(v, notice);
    }

    for (const v of claudeDotDashVariants(baseKey)) {
      if (!activeBaseKeys.has(v) && !map.has(v)) {
        map.set(v, notice);
      }
    }
  }

  return map;
}

export function parseGoogleDeprecationsText(txt: string): Map<string, DeprecationNotice> {
  const map = new Map<string, DeprecationNotice>();
  const tableRegex = /\{%\s*table\s*%\}([\s\S]*?)\{%\s*\/table\s*%\}/g;

  for (const tableMatch of txt.matchAll(tableRegex)) {
    const tableBody = tableMatch[1];
    const blocks = tableBody.split(/\r?\n\s*---\s*\r?\n/);

    for (let i = 0; i < blocks.length; i++) {
      const bulletLines = blocks[i]
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith("*"))
        .map((l) => l.replace(/^\*\s*/, "").trim());

      if (bulletLines.length < 3) continue;
      // Skip header block (`* Model`, `* Release date`, `* Shutdown date`, ...)
      if (bulletLines[0].toLowerCase() === "model") continue;

      const modelCell = bulletLines[0];
      const shutdownCell = bulletLines[2];
      const replacementCell = bulletLines[3] ?? "";

      const sunsetAt = parseLooseUtcDate(shutdownCell);
      if (!sunsetAt) continue;

      const backtickIds = [...modelCell.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
      const ids = backtickIds.length > 0 ? backtickIds : [modelCell];
      const replacementModel = extractReplacementLabel(replacementCell);

      for (const rawId of ids) {
        const key = cleanModelIdentifier(rawId);
        if (!key || map.has(key)) continue;
        map.set(key, {
          sunsetAt,
          replacementModel,
          sourceUrl: GOOGLE_DEPRECATIONS_PAGE,
          sourceLabel: "Google Gemini Docs",
        });
      }
    }
  }

  return map;
}

function getCandidateKeysForModel(model: {
  slug: string;
  name: string;
  openrouterId: string | null;
}): string[] {
  const candidates = new Set<string>();

  const addWithVariants = (raw: string | null | undefined) => {
    if (!raw) return;
    const cleaned = cleanModelIdentifier(raw);
    if (!cleaned) return;
    for (const v of claudeDotDashVariants(cleaned)) {
      candidates.add(v);
    }
  };

  // Prefer canonical model name first (e.g. `gemini-2.5-pro`), then openrouterId, then slug after `::`
  addWithVariants(model.name);
  addWithVariants(model.openrouterId);
  const slugPart = model.slug.includes("::") ? model.slug.split("::")[1] : model.slug;
  addWithVariants(slugPart);

  return [...candidates];
}

function computeAlertStage(status: string, daysLeft: number | null): number {
  if (status === "RETIRED") return 4;
  if (status !== "DEPRECATING") return 0;
  if (daysLeft !== null && daysLeft <= 1) return 4;
  if (daysLeft !== null && daysLeft <= 7) return 3;
  if (daysLeft !== null && daysLeft <= 30) return 2;
  return 1;
}

export async function syncDeprecations(
  openRouterExpirations?: Map<string, string>
): Promise<SyncResult> {
  let modelsProcessed = 0;
  let warningsUpdated = 0;

  try {
    const [openaiRes, anthropicRes, googleRes, orRes] = await Promise.allSettled([
      fetch(OPENAI_DEPRECATIONS_MD, {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }),
      fetch(ANTHROPIC_DEPRECATIONS_MD, {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }),
      fetch(GOOGLE_DEPRECATIONS_MD, {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }),
      openRouterExpirations
        ? Promise.resolve(null)
        : fetch("https://openrouter.ai/api/v1/models", {
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: AbortSignal.timeout(15_000),
          }),
    ]);

    const combined = new Map<string, DeprecationNotice>();

    // 1. Official provider deprecation feeds (highest priority: includes replacementModel + official docs link)
    if (openaiRes.status === "fulfilled" && openaiRes.value?.ok) {
      const md = await openaiRes.value.text();
      for (const [k, v] of parseOpenAIDeprecationsMarkdown(md)) {
        combined.set(k, v);
      }
    }

    if (anthropicRes.status === "fulfilled" && anthropicRes.value?.ok) {
      const md = await anthropicRes.value.text();
      for (const [k, v] of parseAnthropicDeprecationsMarkdown(md)) {
        if (!combined.has(k)) combined.set(k, v);
      }
    }

    if (googleRes.status === "fulfilled" && googleRes.value?.ok) {
      const txt = await googleRes.value.text();
      for (const [k, v] of parseGoogleDeprecationsText(txt)) {
        if (!combined.has(k)) combined.set(k, v);
      }
    }

    // 2. OpenRouter `expiration_date` across all providers
    let orExpMap = openRouterExpirations;
    if (!orExpMap && orRes.status === "fulfilled" && orRes.value?.ok) {
      const json = (await orRes.value.json()) as {
        data?: Array<{ id?: string; expiration_date?: string | null }>;
      };
      orExpMap = new Map<string, string>();
      for (const item of json.data ?? []) {
        if (item.id && item.expiration_date) {
          orExpMap.set(item.id, item.expiration_date);
        }
      }
    }

    if (orExpMap) {
      for (const [orId, expDate] of orExpMap.entries()) {
        const sunsetAt = parseLooseUtcDate(expDate);
        if (!sunsetAt) continue;
        const cleanOrId = orId.replace(/:batch$|:free$/i, "");
        const key = cleanModelIdentifier(cleanOrId);
        if (key && !combined.has(key)) {
          combined.set(key, {
            sunsetAt,
            replacementModel: null,
            sourceUrl: `https://openrouter.ai/${cleanOrId}`,
            sourceLabel: "OpenRouter API",
          });
        }
      }
    }

    const nowMs = Date.now();
    const models = await prisma.model.findMany();

    for (const model of models) {
      modelsProcessed++;
      const candidateKeys = getCandidateKeysForModel(model);

      let matched: DeprecationNotice | undefined;
      for (const key of candidateKeys) {
        const hit = combined.get(key);
        if (hit) {
          matched = hit;
          break;
        }
      }

      if (!matched) {
        if (
          model.status === "DEPRECATING" ||
          model.status === "RETIRED" ||
          model.status === "DEPRECATED" ||
          model.sunsetAt !== null
        ) {
          await prisma.model.update({
            where: { id: model.id },
            data: {
              status: "ACTIVE",
              sunsetAt: null,
              replacementModel: null,
              deprecationSource: null,
              deprecationAlertStage: 0,
            },
          });
        }
        continue;
      }

      const daysLeft = matched.sunsetAt
        ? Math.ceil((matched.sunsetAt.getTime() - nowMs) / (1000 * 60 * 60 * 24))
        : null;

      let nextStatus = "ACTIVE";
      if (matched.forceRetired || (daysLeft !== null && daysLeft <= 0)) {
        nextStatus = "RETIRED";
      } else if (daysLeft === null || daysLeft <= DEPRECATION_WINDOW_DAYS) {
        nextStatus = "DEPRECATING";
      }

      const targetStage = computeAlertStage(nextStatus, daysLeft);
      let nextAlertStage = model.deprecationAlertStage;

      if (targetStage > model.deprecationAlertStage) {
        nextAlertStage = targetStage;
        warningsUpdated++;

        const dateLabel = matched.sunsetAt
          ? matched.sunsetAt.toISOString().slice(0, 10)
          : "date TBA";
        const replaceSuffix = matched.replacementModel
          ? ` → Replace with: ${matched.replacementModel}`
          : "";

        const summary =
          nextStatus === "RETIRED"
            ? `Retired (${dateLabel}): ${model.name}${replaceSuffix}`
            : daysLeft !== null
            ? `Deprecating in ${daysLeft}d (${dateLabel}): ${model.name}${replaceSuffix}`
            : `Deprecating (${dateLabel}): ${model.name}${replaceSuffix}`;

        await prisma.marketEvent.create({
          data: {
            modelId: model.id,
            type: "DEPRECATION",
            field: nextStatus,
            pctChange: daysLeft,
            summary,
          },
        });
      }

      const prevSunsetIso = model.sunsetAt?.toISOString() ?? null;
      const nextSunsetIso = matched.sunsetAt?.toISOString() ?? null;

      if (
        model.status !== nextStatus ||
        prevSunsetIso !== nextSunsetIso ||
        model.replacementModel !== matched.replacementModel ||
        model.deprecationSource !== matched.sourceUrl ||
        model.deprecationAlertStage !== nextAlertStage
      ) {
        await prisma.model.update({
          where: { id: model.id },
          data: {
            status: nextStatus,
            sunsetAt: matched.sunsetAt,
            replacementModel: matched.replacementModel,
            deprecationSource: matched.sourceUrl,
            deprecationAlertStage: nextAlertStage,
          },
        });
      }
    }

    await prisma.syncLog.create({
      data: {
        source: "DEPRECATIONS",
        status: "SUCCESS",
        modelsProcessed,
        newModelsCount: 0,
        priceChangesCount: warningsUpdated,
      },
    });

    return {
      source: "DEPRECATIONS",
      status: "SUCCESS",
      modelsProcessed,
      newModelsCount: 0,
      priceChangesCount: warningsUpdated,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown deprecation sync error";
    await prisma.syncLog.create({
      data: {
        source: "DEPRECATIONS",
        status: "FAILED",
        modelsProcessed,
        newModelsCount: 0,
        priceChangesCount: warningsUpdated,
        errorMessage: message,
      },
    });
    return {
      source: "DEPRECATIONS",
      status: "FAILED",
      modelsProcessed,
      newModelsCount: 0,
      priceChangesCount: warningsUpdated,
      errorMessage: message,
    };
  }
}
