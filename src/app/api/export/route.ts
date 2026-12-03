import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function csvEscape(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category");
  const tier = searchParams.get("tier");

  const where: Record<string, unknown> = {};
  if (category && category !== "All") where.category = category;
  if (tier && tier !== "All") where.puchoTier = tier;

  const models = await prisma.model.findMany({
    where,
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  const headers = [
    "Slug",
    "Model Name",
    "Provider",
    "Category",
    "Pucho Tier",
    "Source",
    "Input ($/1M)",
    "Output ($/1M)",
    "Cache Read ($/1M)",
    "Cache Write ($/1M)",
    "24h Change (%)",
    "New Arrival",
    "Context Length",
    "Last Updated",
  ];

  const rows = models.map((m) =>
    [
      m.slug,
      m.name,
      m.provider,
      m.category,
      m.puchoTier ?? "",
      m.source,
      Number(m.latestInput).toFixed(4),
      Number(m.latestOutput).toFixed(4),
      m.latestCacheRead !== null ? Number(m.latestCacheRead).toFixed(4) : "",
      m.latestCacheWrite !== null ? Number(m.latestCacheWrite).toFixed(4) : "",
      Number(m.change24hPct).toFixed(2),
      m.isNew ? "YES" : "NO",
      m.contextLength ?? "",
      m.lastUpdatedAt.toISOString(),
    ]
      .map(csvEscape)
      .join(",")
  );

  const csv = [headers.join(","), ...rows].join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ai-models-pricing-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
