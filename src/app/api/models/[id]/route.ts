import { NextResponse } from "next/server";
import { z } from "zod";
import { MODEL_CATEGORIES, PUCHO_TIERS } from "@/lib/categorize";
import { prisma } from "@/lib/prisma";

function getRangeStartDate(range: string): Date | null {
  const now = Date.now();
  switch (range) {
    case "7d":
      return new Date(now - 7 * 24 * 60 * 60 * 1000);
    case "1m":
      return new Date(now - 30 * 24 * 60 * 60 * 1000);
    case "3m":
      return new Date(now - 90 * 24 * 60 * 60 * 1000);
    case "1y":
      return new Date(now - 365 * 24 * 60 * 60 * 1000);
    default:
      return null;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") ?? "1m";
    const startDate = getRangeStartDate(range);

    const model = await prisma.model.findUnique({
      where: { id },
      include: {
        snapshots: {
          where: startDate ? { recordedAt: { gte: startDate } } : undefined,
          orderBy: { recordedDate: "asc" },
        },
        events: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });

    if (!model) {
      return NextResponse.json({ error: "Model not found" }, { status: 404 });
    }

    return NextResponse.json({
      id: model.id,
      slug: model.slug,
      name: model.name,
      provider: model.provider,
      category: model.category,
      puchoTier: model.puchoTier,
      source: model.source,
      pricingUnit: model.pricingUnit,
      contextLength: model.contextLength,
      modality: model.modality,
      latestInput: Number(model.latestInput),
      latestOutput: Number(model.latestOutput),
      latestCacheRead: model.latestCacheRead !== null ? Number(model.latestCacheRead) : null,
      latestCacheWrite: model.latestCacheWrite !== null ? Number(model.latestCacheWrite) : null,
      change24hPct: Number(model.change24hPct),
      status: model.status,
      sunsetAt: model.sunsetAt ? model.sunsetAt.toISOString() : null,
      replacementModel: model.replacementModel,
      deprecationSource: model.deprecationSource,
      isNew: model.isNew,
      firstSeenAt: model.firstSeenAt.toISOString(),
      snapshots: model.snapshots.map((s) => ({
        date: s.recordedDate,
        source: s.source,
        input: Number(s.inputPrice),
        output: Number(s.outputPrice),
        cacheRead: s.cacheReadPrice !== null ? Number(s.cacheReadPrice) : null,
        cacheWrite: s.cacheWritePrice !== null ? Number(s.cacheWritePrice) : null,
      })),
      events: model.events.map((e) => ({
        id: e.id,
        type: e.type,
        summary: e.summary,
        pctChange: e.pctChange !== null ? Number(e.pctChange) : null,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("[GET /api/models/[id]] Error:", err);
    return NextResponse.json({ error: "Failed to load model details" }, { status: 500 });
  }
}

const PatchSchema = z.object({
  puchoTier: z.enum(PUCHO_TIERS).nullable().optional(),
  category: z.enum(MODEL_CATEGORIES).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = PatchSchema.parse(body);

    const updated = await prisma.model.update({
      where: { id },
      data: {
        ...(parsed.puchoTier !== undefined ? { puchoTier: parsed.puchoTier } : {}),
        ...(parsed.category !== undefined ? { category: parsed.category } : {}),
      },
    });

    return NextResponse.json({
      id: updated.id,
      puchoTier: updated.puchoTier,
      category: updated.category,
    });
  } catch (err) {
    console.error("[PATCH /api/models/[id]] Error:", err);
    return NextResponse.json({ error: "Invalid model update payload" }, { status: 400 });
  }
}
