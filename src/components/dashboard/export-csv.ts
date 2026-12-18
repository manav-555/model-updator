import { toCsv } from "@/lib/csv";
import { unitLabel, type Model } from "@/lib/model-insights";

const HEADER = [
  "Model",
  "Provider",
  "Category",
  "Pucho Tier",
  "Input (USD)",
  "Output (USD)",
  "Cached (USD)",
  "Unit",
  "Last Change Date",
  "Input Change (%)",
  "Output Change (%)",
  "Status",
  "End Date",
  "Replacement",
  "New This Week",
  "Context Length",
  "Price Source",
  "Check This Price",
  "Model ID",
];

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : Number(value.toFixed(2));

/** Downloads every model matching the current filters, in the order shown. */
export function downloadCsv(models: Model[], today: string): void {
  const rows = models.map((m) => {
    const priceUnknown = m.noPrice && !m.freeName;
    return [
      m.name,
      m.provider,
      m.category,
      m.puchoTier,
      priceUnknown ? "" : m.latestInput,
      priceUnknown ? "" : m.latestOutput,
      m.latestCacheRead,
      unitLabel(m),
      m.lastChange?.date,
      percent(m.lastChange?.input.pct),
      percent(m.lastChange?.output.pct),
      m.retired ? "Retired" : m.ending ? "Ending" : "Active",
      m.endDate,
      m.replacementModel,
      m.newThisWeek ? "Yes" : "No",
      m.contextLength,
      m.source,
      m.warnings.join(" "),
      m.slug,
    ];
  });

  // The byte order mark makes Excel read the file as UTF-8
  const blob = new Blob(["﻿", toCsv([HEADER, ...rows])], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ai-model-prices-${today}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
