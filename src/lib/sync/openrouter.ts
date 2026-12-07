import { z } from "zod";
import * as cheerio from "cheerio";
import { prisma } from "@/lib/prisma";
import { categorizeModel, extractProvider } from "@/lib/categorize";
import { SHEET_WATCHLIST } from "@/lib/sheet-watchlist";

const OpenRouterModelSchema = z.object({
  id: z.string(),
  name: z.string(),
  created: z.number().optional(),
  description: z.string().nullable().optional(),
  context_length: z.number().nullable().optional(),
  architecture: z
    .object({
      modality: z.string().nullable().optional(),
      input_modalities: z.array(z.string()).nullable().optional(),
      output_modalities: z.array(z.string()).nullable().optional(),
    })
    .nullable()
    .optional(),
  pricing: z
    .object({
      prompt: z.string().optional(),
      completion: z.string().optional(),
      input_cache_read: z.string().optional(),
      input_cache_write: z.string().optional(),
    })
    .optional(),
  expiration_date: z.string().nullable().optional(),
  supported_parameters: z.array(z.string()).nullable().optional(),
});

const OpenRouterResponseSchema = z.object({
  data: z.array(OpenRouterModelSchema),
});

function toPerMillion(perTokenStr?: string): number | null {
  if (!perTokenStr) return null;
  const val = Number(perTokenStr);
  if (!Number.isFinite(val) || val < 0) return null;
  return Math.round(val * 1_000_000 * 1_000_000) / 1_000_000;
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function calcPctChange(oldVal: number, newVal: number): number {
  if (oldVal <= 0) return newVal > 0 ? 100 : 0;
  return Math.round(((newVal - oldVal) / oldVal) * 10000) / 100;
}

function isDynamicRouterAlias(id: string): boolean {
  return id.startsWith("~");
}

function isStandardOpenRouterVariant(id: string): boolean {
  return !id.endsWith(":batch") && !id.endsWith(":free") && !isDynamicRouterAlias(id);
}

function detectPricingUnit(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("char")) return "PER_1M_CHARS";
  if (lower.includes("image")) return "PER_IMAGE";
  if (lower.includes("min")) return "PER_MINUTE";
  if (lower.includes("sec")) return "PER_SECOND";
  return "PER_1M_TOKENS";
}

interface ScrapedModelMeta {
  input: number;
  output: number;
  unit: string;
  releasedAt: Date | null;
}

async function fetchOpenRouterModelPageMeta(
  orId: string
): Promise<ScrapedModelMeta | null> {
  try {
    let releasedAt: Date | null = null;
    let input: number | null = null;
    let output: number | null = null;
    let unit = "PER_1M_TOKENS";

    // 1. Try OpenRouter SSR model page for Released date + Input vs Output breakdown
    const pageRes = await fetch(`https://openrouter.ai/${orId}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const $ = cheerio.load(html);

      $("dt").each((_, dt) => {
        const label = $(dt).text().trim().toLowerCase();
        const valText = $(dt).next("dd").text().trim();

        if (label === "released" && valText) {
          const parsedDate = new Date(valText);
          if (!Number.isNaN(parsedDate.getTime())) {
            releasedAt = parsedDate;
          }
          return;
        }

        const m = valText.match(/\$([0-9]+(?:\.[0-9]+)?)/);
        if (!m) return;
        const val = Number(m[1]);
        if (!Number.isFinite(val)) return;

        const detected = detectPricingUnit(valText);
        if (detected !== "PER_1M_TOKENS") unit = detected;

        if (label.includes("input") && input === null) input = val;
        else if (label.includes("output") && !label.includes("high-res") && output === null) {
          output = val;
        } else if (label === "price" && output === null) {
          output = val;
        }
      });

      if (input !== null || output !== null) {
        return { input: input ?? 0, output: output ?? 0, unit, releasedAt };
      }
    }

    // 2. Fallback to llms.txt summary pricing
    const res = await fetch(`https://openrouter.ai/${orId}/llms.txt`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      if (orId.endsWith(":free")) {
        return { input: 0, output: 0, unit: "PER_1M_TOKENS", releasedAt };
      }
      return null;
    }
    const text = await res.text();
    const pricingSection = text.split("## Pricing")[1]?.split("## ")[0] ?? "";
    const match = pricingSection.match(/\$([0-9]+(?:\.[0-9]+)?)\s*\/\s*([^\r\n]+)/i);
    if (!match) {
      if (orId.endsWith(":free") || /\$0\b|free/i.test(pricingSection)) {
        return { input: 0, output: 0, unit: "PER_1M_TOKENS", releasedAt };
      }
      return null;
    }
    const price = Number(match[1]);
    if (!Number.isFinite(price)) return null;
    unit = detectPricingUnit(match[2]);
    return { input: 0, output: price, unit, releasedAt };
  } catch {
    return null;
  }
}

interface NewestCatalogItem {
  id: string;
  name: string;
}

/**
 * Fetches OpenRouter's multi-modality newest catalog (`?order=newest`),
 * which includes Speech, Audio, Image, Video, Transcription, and Text models
 * that are not all present in `/api/v1/models`.
 */
async function fetchOpenRouterNewestCatalog(): Promise<NewestCatalogItem[]> {
  try {
    const res = await fetch("https://openrouter.ai/models?order=newest", {
      headers: { Accept: "text/html" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    const items: NewestCatalogItem[] = [];

    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const raw = $(el).html();
        if (!raw) return;
        const json = JSON.parse(raw);
        const list =
          json?.["@type"] === "ItemList"
            ? json.itemListElement
            : json?.mainEntity?.["@type"] === "ItemList"
            ? json.mainEntity.itemListElement
            : null;
        if (!Array.isArray(list)) return;

        for (const entry of list) {
          const url: string | undefined = entry?.item ?? entry?.url;
          const name: string | undefined = entry?.name;
          if (!url || !name) continue;
          const slug = url.replace(/^https?:\/\/openrouter\.ai\//i, "").trim();
          if (!slug || slug.includes("?")) continue;
          items.push({ id: slug, name });
        }
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    });

    return items;
  } catch {
    return [];
  }
}

export type SyncMode = "full" | "models-only";

export interface SyncResult {
  source: string;
  status: "SUCCESS" | "PARTIAL" | "FAILED";
  modelsProcessed: number;
  newModelsCount: number;
  priceChangesCount: number;
  errorMessage?: string;
  expirations?: Map<string, string>;
}

export async function ensureWatchlistSeeded(): Promise<number> {
  let createdCount = 0;
  for (const item of SHEET_WATCHLIST) {
    const exists = await prisma.model.findUnique({ where: { slug: item.slug } });
    if (!exists) {
      await prisma.model.create({
        data: {
          slug: item.slug,
          openrouterId: item.openrouterId,
          name: item.name,
          provider: item.provider,
          category: item.category,
          puchoTier: item.puchoTier,
          source: item.openrouterId ? "OPENROUTER" : item.provider.toUpperCase(),
          isNew: false,
        },
      });
      createdCount++;
    } else if (exists.openrouterId !== item.openrouterId) {
      await prisma.model.update({
        where: { id: exists.id },
        data: { openrouterId: item.openrouterId },
      });
    }
  }
  return createdCount;
}

export async function syncOpenRouterModels(
  options: { mode?: SyncMode } = {}
): Promise<SyncResult> {
  const mode: SyncMode = options.mode ?? "full";
  const logSource = mode === "models-only" ? "OPENROUTER_WATCHER" : "OPENROUTER";
  const today = getTodayDateString();
  let newModelsCount = 0;
  let priceChangesCount = 0;
  let modelsProcessed = 0;

  try {
    // Remove previously auto-ingested dynamic `~` router aliases (not part of curated sheet)
    await prisma.model.deleteMany({
      where: {
        slug: { startsWith: "~" },
        puchoTier: null,
      },
    });

    await ensureWatchlistSeeded();

    const [res, newestCatalog] = await Promise.all([
      fetch("https://openrouter.ai/api/v1/models", {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }),
      fetchOpenRouterNewestCatalog(),
    ]);

    if (!res.ok) {
      throw new Error(`OpenRouter API returned HTTP ${res.status}`);
    }

    const json = await res.json();
    const parsed = OpenRouterResponseSchema.parse(json);

    const expirations = new Map<string, string>();
    for (const m of parsed.data) {
      if (m.expiration_date) {
        expirations.set(m.id, m.expiration_date);
      }
    }

    const allApiById = new Map(parsed.data.map((m) => [m.id, m]));
    const standardModels = parsed.data.filter((m) => isStandardOpenRouterVariant(m.id));
    const orById = new Map(standardModels.map((m) => [m.id, m]));

    // Build lookup set of all currently tracked OpenRouter IDs
    const trackedModels = await prisma.model.findMany();
    const trackedOrIds = new Set<string>();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    for (const model of trackedModels) {
      const orId = model.openrouterId ?? (allApiById.has(model.slug) ? model.slug : null);
      if (!orId) continue;
      trackedOrIds.add(orId);
      trackedOrIds.add(orId.replace(/:free$/, ""));
    }

    // 1. Update prices on all tracked models in our DB (only during full 12h pricing sync)
    if (mode === "full") {
      for (const model of trackedModels) {
        const orId = model.openrouterId ?? (allApiById.has(model.slug) ? model.slug : null);
        if (!orId) continue;

        const item = orById.get(orId) ?? allApiById.get(orId);
        if (!item) {
          const meta = await fetchOpenRouterModelPageMeta(orId);
          if (meta) {
            await prisma.model.update({
              where: { id: model.id },
              data: {
                source: "OPENROUTER",
                pricingUnit: meta.unit,
                latestInput: meta.input,
                latestOutput: meta.output,
                isNew: model.isNew && model.firstSeenAt > sevenDaysAgo,
              },
            });
            await prisma.priceSnapshot.upsert({
              where: {
                modelId_source_recordedDate: {
                  modelId: model.id,
                  source: "OPENROUTER",
                  recordedDate: today,
                },
              },
              update: {
                inputPrice: meta.input,
                outputPrice: meta.output,
              },
              create: {
                modelId: model.id,
                source: "OPENROUTER",
                inputPrice: meta.input,
                outputPrice: meta.output,
                recordedDate: today,
              },
            });
            modelsProcessed++;
          }
          continue;
        }

        const inputPer1M = toPerMillion(item.pricing?.prompt) ?? 0;
        const outputPer1M = toPerMillion(item.pricing?.completion) ?? 0;
        const cacheReadPer1M = toPerMillion(item.pricing?.input_cache_read);
        const cacheWritePer1M = toPerMillion(item.pricing?.input_cache_write);

        const prevInput = Number(model.latestInput);
        const prevOutput = Number(model.latestOutput);
        const hasPriorSnapshot =
          model.lastUpdatedAt > model.firstSeenAt || prevInput > 0 || prevOutput > 0;
        const isDynamicAlias = isDynamicRouterAlias(orId);

        const inputChanged =
          !isDynamicAlias && hasPriorSnapshot && Math.abs(prevInput - inputPer1M) > 0.000001;
        const outputChanged =
          !isDynamicAlias && hasPriorSnapshot && Math.abs(prevOutput - outputPer1M) > 0.000001;

        let change24hPct = isDynamicAlias ? 0 : Number(model.change24hPct);

        if (inputChanged || outputChanged) {
          priceChangesCount++;
          const pct = inputChanged
            ? calcPctChange(prevInput, inputPer1M)
            : calcPctChange(prevOutput, outputPer1M);
          change24hPct = pct;

          const eventType = pct < 0 ? "PRICE_DROP" : "PRICE_HIKE";
          const field = inputChanged ? "input" : "output";
          const oldVal = inputChanged ? prevInput : prevOutput;
          const newVal = inputChanged ? inputPer1M : outputPer1M;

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
            contextLength: item.context_length ?? model.contextLength,
            modality: item.architecture?.modality ?? model.modality,
            latestInput: inputPer1M,
            latestOutput: outputPer1M,
            latestCacheRead: cacheReadPer1M,
            latestCacheWrite: cacheWritePer1M,
            change24hPct,
            isNew: model.isNew && model.firstSeenAt > sevenDaysAgo,
          },
        });

        await prisma.priceSnapshot.upsert({
          where: {
            modelId_source_recordedDate: {
              modelId: model.id,
              source: "OPENROUTER",
              recordedDate: today,
            },
          },
          update: {
            inputPrice: inputPer1M,
            outputPrice: outputPer1M,
            cacheReadPrice: cacheReadPer1M,
            cacheWritePrice: cacheWritePer1M,
          },
          create: {
            modelId: model.id,
            source: "OPENROUTER",
            inputPrice: inputPer1M,
            outputPrice: outputPer1M,
            cacheReadPrice: cacheReadPer1M,
            cacheWritePrice: cacheWritePer1M,
            recordedDate: today,
          },
        });

        modelsProcessed++;
      }
    }

    // 2. Detect NEW arrivals from `/api/v1/models` (Text/Multimodal models created in last 7 days)
    const sevenDaysAgoEpoch = Math.floor(sevenDaysAgo.getTime() / 1000);
    for (const item of standardModels) {
      if (trackedOrIds.has(item.id)) continue;
      if (!item.created || item.created < sevenDaysAgoEpoch) continue;

      const inputPer1M = toPerMillion(item.pricing?.prompt) ?? 0;
      const outputPer1M = toPerMillion(item.pricing?.completion) ?? 0;
      const cacheReadPer1M = toPerMillion(item.pricing?.input_cache_read);
      const cacheWritePer1M = toPerMillion(item.pricing?.input_cache_write);

      const category = categorizeModel({
        id: item.id,
        name: item.name,
        description: item.description,
        modality: item.architecture?.modality,
        inputModalities: item.architecture?.input_modalities,
        outputModalities: item.architecture?.output_modalities,
        supportedParameters: item.supported_parameters,
      });

      const created = await prisma.model.create({
        data: {
          slug: item.id,
          openrouterId: item.id,
          name: item.name,
          provider: extractProvider(item.id),
          category,
          source: "OPENROUTER",
          pricingUnit: "PER_1M_TOKENS",
          contextLength: item.context_length ?? null,
          modality: item.architecture?.modality ?? null,
          latestInput: inputPer1M,
          latestOutput: outputPer1M,
          latestCacheRead: cacheReadPer1M,
          latestCacheWrite: cacheWritePer1M,
          change24hPct: 0,
          isNew: true,
        },
      });

      trackedOrIds.add(item.id);

      await prisma.marketEvent.create({
        data: {
          modelId: created.id,
          type: "NEW_MODEL",
          newValue: inputPer1M,
          summary: `New arrival: ${item.name} (${category}) at $${inputPer1M.toFixed(2)} / $${outputPer1M.toFixed(2)} per 1M`,
        },
      });

      await prisma.priceSnapshot.create({
        data: {
          modelId: created.id,
          source: "OPENROUTER",
          inputPrice: inputPer1M,
          outputPrice: outputPer1M,
          cacheReadPrice: cacheReadPer1M,
          cacheWritePrice: cacheWritePer1M,
          recordedDate: today,
        },
      });

      newModelsCount++;
      modelsProcessed++;
    }

    // 3. Detect NEW arrivals across ALL modalities (Speech, Audio, Image, Video, Transcription, and free-only launches)
    //    from OpenRouter's newest catalog (`?order=newest`, top 25 newest entries)
    for (const entry of newestCatalog.slice(0, 25)) {
      if (isDynamicRouterAlias(entry.id) || entry.id.endsWith(":batch")) continue;
      const baseSlug = entry.id.replace(/:free$/, "");
      if (trackedOrIds.has(entry.id) || trackedOrIds.has(baseSlug)) continue;
      // If a paid base version exists in the API, prefer the paid version over `:free`
      if (entry.id.endsWith(":free") && allApiById.has(baseSlug)) continue;

      const apiItem = allApiById.get(entry.id);
      if (apiItem) {
        if (apiItem.created && apiItem.created < sevenDaysAgoEpoch) continue;
        const inputPer1M = toPerMillion(apiItem.pricing?.prompt) ?? 0;
        const outputPer1M = toPerMillion(apiItem.pricing?.completion) ?? 0;
        const cacheReadPer1M = toPerMillion(apiItem.pricing?.input_cache_read);
        const cacheWritePer1M = toPerMillion(apiItem.pricing?.input_cache_write);
        const category = categorizeModel({
          id: apiItem.id,
          name: apiItem.name,
          description: apiItem.description,
          modality: apiItem.architecture?.modality,
          inputModalities: apiItem.architecture?.input_modalities,
          outputModalities: apiItem.architecture?.output_modalities,
          supportedParameters: apiItem.supported_parameters,
        });

        const created = await prisma.model.create({
          data: {
            slug: apiItem.id,
            openrouterId: apiItem.id,
            name: apiItem.name,
            provider: extractProvider(apiItem.id),
            category,
            source: "OPENROUTER",
            pricingUnit: "PER_1M_TOKENS",
            contextLength: apiItem.context_length ?? null,
            modality: apiItem.architecture?.modality ?? null,
            latestInput: inputPer1M,
            latestOutput: outputPer1M,
            latestCacheRead: cacheReadPer1M,
            latestCacheWrite: cacheWritePer1M,
            change24hPct: 0,
            isNew: true,
          },
        });
        trackedOrIds.add(entry.id);
        trackedOrIds.add(baseSlug);

        await prisma.marketEvent.create({
          data: {
            modelId: created.id,
            type: "NEW_MODEL",
            newValue: inputPer1M,
            summary: `New arrival: ${apiItem.name} (${category})`,
          },
        });
        await prisma.priceSnapshot.create({
          data: {
            modelId: created.id,
            source: "OPENROUTER",
            inputPrice: inputPer1M,
            outputPrice: outputPer1M,
            cacheReadPrice: cacheReadPer1M,
            cacheWritePrice: cacheWritePer1M,
            recordedDate: today,
          },
        });
        newModelsCount++;
        modelsProcessed++;
      } else {
        // Non-token modality model (Speech, Audio, Image, Video, Transcription)
        const meta = await fetchOpenRouterModelPageMeta(entry.id);
        if (!meta) continue;
        // Stop once we pass the 7-day window in the newest-ordered list
        if (meta.releasedAt && meta.releasedAt < sevenDaysAgo) continue;

        const category = categorizeModel({ id: entry.id, name: entry.name });
        const created = await prisma.model.create({
          data: {
            slug: entry.id,
            openrouterId: entry.id,
            name: entry.name,
            provider: extractProvider(entry.id),
            category,
            source: "OPENROUTER",
            pricingUnit: meta.unit,
            latestInput: meta.input,
            latestOutput: meta.output,
            change24hPct: 0,
            isNew: true,
          },
        });
        trackedOrIds.add(entry.id);
        trackedOrIds.add(baseSlug);

        const displayPrice = meta.output > 0 ? meta.output : meta.input;
        await prisma.marketEvent.create({
          data: {
            modelId: created.id,
            type: "NEW_MODEL",
            newValue: displayPrice,
            summary: `New arrival: ${entry.name} (${category}) at $${displayPrice.toFixed(2)} (${meta.unit})`,
          },
        });
        await prisma.priceSnapshot.create({
          data: {
            modelId: created.id,
            source: "OPENROUTER",
            inputPrice: meta.input,
            outputPrice: meta.output,
            recordedDate: today,
          },
        });
        newModelsCount++;
        modelsProcessed++;
      }
    }

    await prisma.syncLog.create({
      data: {
        source: logSource,
        status: "SUCCESS",
        modelsProcessed,
        newModelsCount,
        priceChangesCount,
      },
    });

    return {
      source: logSource,
      status: "SUCCESS",
      modelsProcessed,
      newModelsCount,
      priceChangesCount,
      expirations,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown OpenRouter sync error";
    await prisma.syncLog.create({
      data: {
        source: logSource,
        status: "FAILED",
        modelsProcessed,
        newModelsCount,
        priceChangesCount,
        errorMessage: message,
      },
    });
    return {
      source: logSource,
      status: "FAILED",
      modelsProcessed,
      newModelsCount,
      priceChangesCount,
      errorMessage: message,
    };
  }
}
