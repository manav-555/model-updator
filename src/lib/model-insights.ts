/**
 * Turns the raw /api/models payload into what the dashboard shows: price changes
 * worked out from daily history, days until shutdown, and prices worth double-checking.
 * Pure functions only, so every view agrees on the same numbers.
 */

export interface PricePoint {
  date: string;
  input: number;
  output: number;
  cache: number | null;
}

export interface ModelRow {
  id: string;
  slug: string;
  name: string;
  provider: string;
  category: string;
  puchoTier: string | null;
  source: string;
  pricingUnit: string;
  contextLength: number | null;
  modality: string | null;
  latestInput: number;
  latestOutput: number;
  latestCacheRead: number | null;
  status: string;
  sunsetAt: string | null;
  replacementModel: string | null;
  deprecationSource: string | null;
  isNew: boolean;
  firstSeenAt: string;
  sparkline: PricePoint[];
}

export type Side = "input" | "output";

export interface SideChange {
  from: number;
  to: number;
  /** null when this side did not change */
  pct: number | null;
}

export interface PriceChange {
  date: string;
  input: SideChange;
  output: SideChange;
  /** The side that moved most, and by how much */
  main: Side;
  pct: number;
  /** Moved more than 20 times in a day: almost certainly a unit switch, not a price */
  suspicious: boolean;
}

export interface Model extends ModelRow {
  shortName: string;
  history: PricePoint[];
  /** Newest first */
  changes: PriceChange[];
  lastChange: PriceChange | null;
  endDate: string | null;
  daysLeft: number | null;
  retired: boolean;
  ending: boolean;
  newThisWeek: boolean;
  noPrice: boolean;
  freeName: boolean;
  unitUnsure: boolean;
  changedToday: boolean;
  warnings: string[];
}

export type ShowFilter = "" | "today" | "new" | "soon" | "gone" | "doubt";
export type SortKey = "recent" | "name" | "input" | "output" | "change";

const DAY_MS = 86_400_000;
const MEDIA_CATEGORIES = ["Image", "Video", "STT", "TTS"];

/** Snapshots are stored under UTC dates, so "today" has to be UTC as well. */
export function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

/** Moves under 0.05% would show as "0.0%", so they count as no change. */
function percentChange(from: number, to: number): number | null {
  if (from <= 0 || to <= 0) return null;
  const pct = (to / from - 1) * 100;
  return Math.abs(pct) >= 0.05 ? pct : null;
}

function isHugeJump({ from, to }: SideChange): boolean {
  return from > 0 && to > 0 && (to / from > 20 || from / to > 20);
}

/** One point per day. Two sources can record the same day; the later one wins. */
export function dailyHistory(points: PricePoint[]): PricePoint[] {
  const byDate = new Map(points.map((p) => [p.date, p]));
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function findPriceChanges(history: PricePoint[]): PriceChange[] {
  const changes: PriceChange[] = [];
  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1];
    const next = history[i];
    const side = (key: Side): SideChange => ({
      from: prev[key],
      to: next[key],
      pct: percentChange(prev[key], next[key]),
    });
    const input = side("input");
    const output = side("output");
    if (input.pct === null && output.pct === null) continue;

    const main: Side = Math.abs(input.pct ?? 0) >= Math.abs(output.pct ?? 0) ? "input" : "output";
    changes.unshift({
      date: next.date,
      input,
      output,
      main,
      pct: (main === "input" ? input.pct : output.pct) ?? 0,
      suspicious: isHugeJump(input) || isHugeJump(output),
    });
  }
  return changes;
}

function shortenName(name: string): string {
  return name
    .replace(/\s*[[(]Pucho \w+[\])]/i, "")
    .replace(/^[\w-]+\//, "")
    .replace(/^[^:]+: /, "");
}

export function deriveModel(row: ModelRow, today: string): Model {
  const history = dailyHistory(row.sparkline);
  const changes = findPriceChanges(history);
  const lastChange = changes[0] ?? null;
  const endDate = row.sunsetAt?.slice(0, 10) ?? null;
  const daysLeft = endDate ? dayNumber(endDate) - dayNumber(today) : null;
  const retired = row.status === "RETIRED" || (daysLeft !== null && daysLeft <= 0);
  const noPrice = !row.latestInput && !row.latestOutput;
  const freeName = /:free$|\(free\)/i.test(row.slug) || /:free$|\(free\)/i.test(row.name);
  const unitUnsure =
    !noPrice && MEDIA_CATEGORIES.includes(row.category) && row.pricingUnit === "PER_1M_TOKENS";

  const warnings: string[] = [];
  if (unitUnsure) {
    warnings.push(
      "The unit is not confirmed: it is stored as per 1M tokens, which is unusual for this type."
    );
  }
  if (lastChange?.suspicious) {
    warnings.push("The last price moved more than 20 times in a day, so its unit probably changed.");
  }
  if (freeName && !noPrice) warnings.push("The name says free, but a charge is listed.");
  if (noPrice && !freeName) warnings.push("No price was found.");

  return {
    ...row,
    shortName: shortenName(row.name),
    history,
    changes,
    lastChange,
    endDate,
    daysLeft,
    retired,
    ending: !retired && (daysLeft !== null || row.status === "DEPRECATING"),
    newThisWeek:
      row.isNew && dayNumber(today) - dayNumber(row.firstSeenAt.slice(0, 10)) <= 7,
    noPrice,
    freeName,
    unitUnsure,
    changedToday: lastChange !== null && lastChange.date === today && !lastChange.suspicious,
    warnings,
  };
}

const SHOW: Record<Exclude<ShowFilter, "">, (m: Model) => boolean> = {
  today: (m) => m.changedToday,
  new: (m) => m.newThisWeek,
  soon: (m) => m.ending && m.daysLeft !== null && m.daysLeft <= 30,
  gone: (m) => m.retired,
  doubt: (m) => m.warnings.length > 0,
};

export interface Filters {
  query: string;
  /** "" for all, "other" for anything outside the known categories */
  category: string;
  tier: string;
  show: ShowFilter;
}

export function filterModels(models: Model[], filters: Filters, categories: string[]): Model[] {
  const q = filters.query.trim().toLowerCase();
  return models.filter(
    (m) =>
      (!q || `${m.name} ${m.slug} ${m.provider}`.toLowerCase().includes(q)) &&
      (!filters.category ||
        (filters.category === "other"
          ? !categories.includes(m.category)
          : m.category === filters.category)) &&
      (!filters.tier || m.puchoTier === filters.tier) &&
      (!filters.show || SHOW[filters.show](m))
  );
}

/** Models with no value for the sorted column always go last. */
export function sortModels(
  models: Model[],
  key: SortKey,
  direction: 1 | -1,
  show: ShowFilter
): Model[] {
  const list = [...models];
  if (key === "recent") {
    return list.sort(
      (a, b) =>
        (show === "soon" ? (a.daysLeft ?? 0) - (b.daysLeft ?? 0) : 0) ||
        (b.lastChange?.date ?? "").localeCompare(a.lastChange?.date ?? "") ||
        Math.abs(b.lastChange?.pct ?? 0) - Math.abs(a.lastChange?.pct ?? 0) ||
        a.name.localeCompare(b.name)
    );
  }
  if (key === "name") return list.sort((a, b) => a.name.localeCompare(b.name) * direction);

  const value = (m: Model): number | null => {
    if (key === "input") return m.latestInput || null;
    if (key === "output") return m.latestOutput || null;
    return m.lastChange && !m.lastChange.suspicious ? m.lastChange.pct : null;
  };
  return list.sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return (x - y) * direction;
  });
}

/* ---------- wording ---------- */

/** At least two decimals, with more only when rounding would visibly change a small price. */
export function formatUsd(value: number): string {
  let digits = 2;
  while (digits < 6 && Math.abs(Number(value.toFixed(digits)) - value) > value * 0.005) digits++;
  return `$${value.toFixed(digits)}`;
}

export function formatPct(pct: number): string {
  const size = Math.abs(pct);
  return `${size < 9.95 ? size.toFixed(1) : Math.round(size)}%`;
}

export function formatDate(
  date: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }
): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
}

export function formatDaysAgo(date: string, today: string): string {
  const days = dayNumber(today) - dayNumber(date);
  return days === 0 ? "today" : days === 1 ? "yesterday" : formatDate(date);
}

export function formatContext(tokens: number | null): string {
  return tokens ? `${Math.round(tokens / 1000).toLocaleString("en")}K tokens` : "Not listed";
}

const UNITS: Record<string, string> = {
  PER_1M_TOKENS: "per 1M tokens",
  PER_1M_CHARS: "per 1M characters",
  PER_SECOND: "per second",
};

export function unitLabel(m: Model): string {
  if (m.noPrice) return "";
  if (m.unitUnsure) return "unit not confirmed";
  return UNITS[m.pricingUnit] ?? m.pricingUnit.toLowerCase().replace(/_/g, " ");
}

/** Stored text is either a model name or a sentence starting with "No". */
export function replacementLabel(m: Model, prefix: string, fallback: string): string {
  if (!m.replacementModel) return fallback;
  return /^No /.test(m.replacementModel) ? m.replacementModel : `${prefix} ${m.replacementModel}`;
}
