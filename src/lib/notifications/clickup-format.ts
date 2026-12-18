type Numeric = number | string | { toString(): string };

export interface NotifiableEvent {
  type: string;
  field: string | null;
  oldValue: Numeric | null;
  newValue: Numeric | null;
  pctChange: Numeric | null;
  summary: string;
  model: {
    name: string;
    slug: string;
    category: string;
    puchoTier: string | null;
    pricingUnit: string;
    latestInput: Numeric;
    latestOutput: Numeric;
    sunsetAt: Date | null;
    replacementModel: string | null;
    deprecationSource: string | null;
  };
}

/** Fewest decimals (2 to 6) that keep the displayed price within 0.5% of the real one. */
function decimalsFor(value: number): number {
  let decimals = 2;
  while (
    decimals < 6 &&
    Math.abs(Number(value.toFixed(decimals)) - value) > Math.abs(value) * 0.005
  ) {
    decimals++;
  }
  return decimals;
}

function formatUsd(value: number, decimals = decimalsFor(value)): string {
  return `$${value.toFixed(decimals)}`;
}

/** "PER_1M_TOKENS" -> "per 1M tokens" */
function formatUnit(unit: string): string {
  return unit
    .split("_")
    .map((word) => (/^\d/.test(word) ? word : word.toLowerCase()))
    .join(" ");
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]~]/g, "\\$&");
}

function priceChangeLine(event: NotifiableEvent): string {
  if (event.oldValue === null || event.newValue === null || event.pctChange === null) {
    return `- ${escapeMarkdown(event.summary)}`;
  }
  const oldValue = Number(event.oldValue);
  const newValue = Number(event.newValue);
  const pct = Number(event.pctChange);
  const decimals = Math.max(decimalsFor(oldValue), decimalsFor(newValue));
  const sign = pct < 0 ? "-" : "+";
  const field = event.field ? `${event.field} ` : "";

  return (
    `- **${escapeMarkdown(event.model.name)}**: ${field}` +
    `${formatUsd(oldValue, decimals)} → **${formatUsd(newValue, decimals)}** ` +
    `(${sign}${Math.abs(pct).toFixed(1)}%) ${formatUnit(event.model.pricingUnit)}`
  );
}

function newModelLine({ model }: NotifiableEvent): string {
  return (
    `- **${escapeMarkdown(model.name)}** (${escapeMarkdown(model.category)}): ` +
    `input ${formatUsd(Number(model.latestInput))}, output ${formatUsd(Number(model.latestOutput))} ` +
    `${formatUnit(model.pricingUnit)}, \`${model.slug}\``
  );
}

function deprecationLine({ field, pctChange, model }: NotifiableEvent): string {
  const tier = model.puchoTier ? ` (${escapeMarkdown(model.puchoTier)})` : "";
  const date = model.sunsetAt ? model.sunsetAt.toISOString().slice(0, 10) : "date TBA";
  // DEPRECATION events store the days remaining in pctChange.
  const timing =
    field === "RETIRED"
      ? `retired (${date})`
      : pctChange !== null
        ? `shuts down in **${Number(pctChange)} days** (${date})`
        : `shutting down (${date})`;
  const replacement = model.replacementModel
    ? `, replace with \`${model.replacementModel}\``
    : "";
  const source = model.deprecationSource?.startsWith("http")
    ? ` ([source](${model.deprecationSource}))`
    : "";
  return `- **${escapeMarkdown(model.name)}**${tier}: ${timing}${replacement}${source}`;
}

const SECTIONS = [
  { type: "DEPRECATION", title: "⚠️ Deprecation warnings", line: deprecationLine },
  { type: "NEW_MODEL", title: "🆕 New models", line: newModelLine },
  { type: "PRICE_DROP", title: "📉 Price drops", line: priceChangeLine },
  { type: "PRICE_HIKE", title: "📈 Price increases", line: priceChangeLine },
];

/** Builds the Markdown body for ClickUp's `comment_markdown` field. */
export function buildClickUpComment(events: NotifiableEvent[], now = new Date()): string {
  const timestamp = `${now.toISOString().replace("T", " ").slice(0, 16)} UTC`;
  const blocks = [`**🤖 ModelPulse Auto-Update**`, `*${timestamp}*`];

  const addSection = (
    title: string,
    items: NotifiableEvent[],
    line: (event: NotifiableEvent) => string
  ) => {
    if (items.length === 0) return;
    blocks.push(`**${title} (${items.length})**`, items.map(line).join("\n"));
  };

  for (const { type, title, line } of SECTIONS) {
    addSection(
      title,
      events.filter((e) => e.type === type),
      line
    );
  }
  addSection(
    "🔔 Other updates",
    events.filter((e) => !SECTIONS.some((s) => s.type === e.type)),
    (e) => `- ${escapeMarkdown(e.summary)}`
  );

  return blocks.join("\n\n");
}
