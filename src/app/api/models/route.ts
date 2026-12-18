import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  try {
    const category = searchParams.get("category");
    const tier = searchParams.get("tier");
    const search = searchParams.get("search")?.trim();
    const onlyNew = searchParams.get("onlyNew") === "true";
    const onlyDrops = searchParams.get("onlyDrops") === "true";
    const onlyDeprecating = searchParams.get("onlyDeprecating") === "true";

    const where: Record<string, unknown> = {};
    if (category && category !== "All") {
      where.category = category;
    }
    if (tier && tier !== "All") {
      where.puchoTier = tier;
    }
    if (onlyNew) {
      where.isNew = true;
    }
    if (onlyDrops) {
      where.change24hPct = { lt: 0 };
    }
    if (onlyDeprecating) {
      where.status = { in: ["DEPRECATING", "RETIRED"] };
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
        { provider: { contains: search, mode: "insensitive" } },
      ];
    }

    const [models, totalModels, newCount, dropsCount, deprecatingCount, recentEvents, lastSync] =
      await Promise.all([
        prisma.model.findMany({
          where,
          orderBy: [{ isNew: "desc" }, { lastUpdatedAt: "desc" }, { name: "asc" }],
          include: {
            snapshots: {
              // Newest 30, put back in date order below
              orderBy: { recordedAt: "desc" },
              take: 30,
              select: {
                recordedDate: true,
                inputPrice: true,
                outputPrice: true,
                cacheReadPrice: true,
              },
            },
          },
        }),
        prisma.model.count(),
        prisma.model.count({ where: { isNew: true } }),
        prisma.model.count({ where: { change24hPct: { lt: 0 } } }),
        prisma.model.count({ where: { status: { in: ["DEPRECATING", "RETIRED"] } } }),
        prisma.marketEvent.findMany({
          orderBy: { createdAt: "desc" },
          take: 40,
          include: {
            model: {
              select: {
                id: true,
                slug: true,
                name: true,
                category: true,
              },
            },
          },
        }),
        prisma.syncLog.findFirst({
          where: {
            source: { in: ["OPENROUTER", "OPENROUTER_WATCHER"] },
            status: "SUCCESS",
          },
          orderBy: { ranAt: "desc" },
        }),
      ]);

    const serializedModels = models.map((m) => ({
      id: m.id,
      slug: m.slug,
      name: m.name,
      provider: m.provider,
      category: m.category,
      puchoTier: m.puchoTier,
      source: m.source,
      pricingUnit: m.pricingUnit,
      contextLength: m.contextLength,
      modality: m.modality,
      latestInput: Number(m.latestInput),
      latestOutput: Number(m.latestOutput),
      latestCacheRead: m.latestCacheRead !== null ? Number(m.latestCacheRead) : null,
      latestCacheWrite: m.latestCacheWrite !== null ? Number(m.latestCacheWrite) : null,
      change24hPct: Number(m.change24hPct),
      status: m.status,
      sunsetAt: m.sunsetAt ? m.sunsetAt.toISOString() : null,
      replacementModel: m.replacementModel,
      deprecationSource: m.deprecationSource,
      isNew: m.isNew,
      firstSeenAt: m.firstSeenAt.toISOString(),
      lastUpdatedAt: m.lastUpdatedAt.toISOString(),
      sparkline: m.snapshots.toReversed().map((s) => ({
        date: s.recordedDate,
        input: Number(s.inputPrice),
        output: Number(s.outputPrice),
        cache: s.cacheReadPrice !== null ? Number(s.cacheReadPrice) : null,
      })),
    }));

    const avgInput =
      serializedModels.length > 0
        ? serializedModels.reduce((acc, m) => acc + m.latestInput, 0) / serializedModels.length
        : 0;

    // Deduplicate ticker events by modelId so the same model never repeats back-to-back
    const seenEventModelIds = new Set<string>();
    const dedupedEvents = recentEvents.filter((e) => {
      if (seenEventModelIds.has(e.modelId)) return false;
      seenEventModelIds.add(e.modelId);
      return true;
    });

    return NextResponse.json({
      models: serializedModels,
      kpis: {
        totalModels,
        newCount,
        dropsCount,
        deprecatingCount,
        avgInput: Math.round(avgInput * 100) / 100,
      },
      events: dedupedEvents.slice(0, 20).map((e) => ({
        id: e.id,
        modelId: e.model.id,
        type: e.type,
        summary: e.summary,
        pctChange: e.pctChange !== null ? Number(e.pctChange) : null,
        createdAt: e.createdAt.toISOString(),
        modelSlug: e.model.slug,
        modelName: e.model.name,
      })),
      lastSync: lastSync
        ? {
            status: lastSync.status,
            modelsProcessed: lastSync.modelsProcessed,
            newModelsCount: lastSync.newModelsCount,
            priceChangesCount: lastSync.priceChangesCount,
            ranAt: lastSync.ranAt.toISOString(),
          }
        : null,
    });
  } catch (err) {
    console.error("[GET /api/models] Error:", err);
    return NextResponse.json({ error: "Failed to load models" }, { status: 500 });
  }
}
