/**
 * The weekly recap: what happened to model prices in one Monday-to-Sunday week (UTC).
 * Built from the same derived models as the dashboard, so the numbers always agree.
 * Weekly recaps run until the end of 2026; a yearly recap takes over from 2027.
 */
import { dayNumber, type Model, type Side } from "./model-insights";

/** The last day a weekly recap covers. The final week is cut short here. */
export const LAST_WEEKLY_DAY = "2026-12-31";
/** How long the Models page banner offers a new recap */
export const BANNER_DAYS = 7;

const DAY_MS = 86_400_000;

export interface RecapWeek {
  /** ISO week number, e.g. 50 */
  number: number;
  /** Monday */
  from: string;
  /** Sunday, or 31 December for the last week of the year */
  to: string;
}

export interface RecapMove {
  model: Model;
  side: Side;
  pct: number;
  from: number;
  to: number;
  /** The other side, when it moved too */
  other: { side: Side; from: number; to: number; pct: number } | null;
  /** Price changes during the week */
  timesChanged: number;
  /** Daily prices of the main side, from the day before the week to its end */
  line: { date: string; value: number }[];
}

export interface RecapEntry {
  model: Model;
  /** Pucho tiers of any of its listings */
  tiers: string[];
}

export interface RecapModelGroup {
  /** One entry per model, even when it is listed more than once */
  entries: RecapEntry[];
  /** Pucho tiers among them, each named once */
  tiers: string[];
}

export interface WeeklyRecap {
  week: RecapWeek;
  tracked: number;
  newModels: Model[];
  changedCount: number;
  drop: RecapMove | null;
  rise: RecapMove | null;
  busiest: { name: string; model: Model; models: Model[] } | null;
  newKinds: { category: string; count: number }[];
  /** The tier model whose price moved most, if any did */
  tierMove: RecapMove | null;
  tierModelCount: number;
  tierMovedCount: number;
  /** date is set when they all shut down on the same day */
  goodbyes: RecapModelGroup & { date: string | null };
  comingUp: (RecapModelGroup & { date: string; provider: string }) | null;
}

function isoDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** The week holding this date: Monday to Sunday, cut at the end of the weekly run. */
export function weekOf(date: string): RecapWeek {
  const day = dayNumber(date);
  // Day 0 (1 Jan 1970) was a Thursday, so Monday is 3 days on
  const monday = day - ((day + 3) % 7);
  const thursday = monday + 3;
  const year = new Date(thursday * DAY_MS).getUTCFullYear();
  const number = Math.floor((thursday - dayNumber(`${year}-01-01`)) / 7) + 1;
  const sunday = isoDate(monday + 6);
  return {
    number,
    from: isoDate(monday),
    to: sunday > LAST_WEEKLY_DAY && isoDate(monday) <= LAST_WEEKLY_DAY ? LAST_WEEKLY_DAY : sunday,
  };
}

/**
 * Finished weeks we can recap, newest first. A week needs the price from the day before
 * it starts, so the first week of history is skipped.
 */
export function availableWeeks(models: Model[], today: string): RecapWeek[] {
  let firstDay: string | null = null;
  for (const m of models) {
    const first = m.history[0]?.date;
    if (first && (!firstDay || first < firstDay)) firstDay = first;
  }
  if (!firstDay) return [];

  const weeks: RecapWeek[] = [];
  for (let week = weekOf(firstDay); week.from <= LAST_WEEKLY_DAY; ) {
    const dayBefore = isoDate(dayNumber(week.from) - 1);
    if (week.to < today && dayBefore >= firstDay) weeks.unshift(week);
    week = weekOf(isoDate(dayNumber(week.from) + 7));
  }
  return weeks;
}

/** The newest recap, while it is still news. */
export function bannerWeek(weeks: RecapWeek[], today: string): RecapWeek | null {
  const latest = weeks[0];
  if (!latest) return null;
  return dayNumber(today) - dayNumber(latest.to) <= BANNER_DAYS ? latest : null;
}

/** "open ai gpt 5 mini" and "openai_gpt_5_mini(Pucho Lite)" are the same model. */
function sameModelKey(m: Model): string {
  return m.shortName.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function group(models: Model[]): RecapModelGroup {
  const byKey = new Map<string, Model[]>();
  for (const m of models) byKey.set(sameModelKey(m), [...(byKey.get(sameModelKey(m)) ?? []), m]);
  const entries = [...byKey.values()].map((g) => ({
    // Prefer the listing outside a tier, which usually carries the plain name
    model: g.find((m) => !m.puchoTier) ?? g[0],
    tiers: [...new Set(g.map((m) => m.puchoTier).filter((t) => t !== null))],
  }));
  return { entries, tiers: [...new Set(entries.flatMap((e) => e.tiers))].sort() };
}

function pct(from: number, to: number): number | null {
  if (from <= 0 || to <= 0) return null;
  const value = (to / from - 1) * 100;
  return Math.abs(value) >= 0.05 ? value : null;
}

/**
 * How a model's price moved over the week. Left out when the move looks like bad data:
 * a jump the dashboard flags, or input and output moving sharply in opposite directions.
 */
function weekMove(m: Model, week: RecapWeek): RecapMove | null {
  const before = m.history.filter((p) => p.date < week.from).at(-1);
  const during = m.history.filter((p) => p.date >= week.from && p.date <= week.to);
  const end = during.at(-1);
  if (!before || !end) return null;

  const changes = m.changes.filter((c) => c.date >= week.from && c.date <= week.to);
  if (changes.some((c) => c.suspicious)) return null;

  const sides = (["input", "output"] as const)
    .map((side) => ({ side, from: before[side], to: end[side], pct: pct(before[side], end[side]) }))
    .filter((s): s is typeof s & { pct: number } => s.pct !== null)
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  if (sides.length === 0) return null;

  const [main, other = null] = sides;
  if (other && Math.sign(main.pct) !== Math.sign(other.pct) && Math.abs(other.pct) >= 50) {
    return null;
  }
  return {
    model: m,
    ...main,
    other,
    timesChanged: changes.length,
    line: [before, ...during].map((p) => ({ date: p.date, value: p[main.side] })),
  };
}

function providerName(m: Model): string {
  const prefix = m.name.match(/^([^:/]+):/)?.[1];
  return prefix ?? m.provider.charAt(0).toUpperCase() + m.provider.slice(1);
}

export function buildWeeklyRecap(all: Model[], week: RecapWeek): WeeklyRecap {
  const inWeek = (date: string | null) => !!date && date >= week.from && date <= week.to;
  const models = all.filter((m) => m.firstSeenAt.slice(0, 10) <= week.to);

  const newModels = models.filter((m) => inWeek(m.firstSeenAt.slice(0, 10)));
  const moves = models.map((m) => weekMove(m, week)).filter((m) => m !== null);
  const changedCount = models.filter((m) =>
    m.changes.some((c) => inWeek(c.date) && !c.suspicious)
  ).length;

  const biggest = (list: RecapMove[]) =>
    list.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0] ?? null;
  const drop = biggest(moves.filter((m) => m.pct < 0));
  const rise = biggest(moves.filter((m) => m.pct > 0));

  const byProvider = new Map<string, Model[]>();
  for (const m of newModels) {
    byProvider.set(providerName(m), [...(byProvider.get(providerName(m)) ?? []), m]);
  }
  const [busiestName, busiestModels] =
    [...byProvider].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0] ??
    [];
  const busiest =
    busiestName && busiestModels && busiestModels.length >= 2
      ? { name: busiestName, model: busiestModels[0], models: busiestModels }
      : null;

  const kinds = new Map<string, number>();
  for (const m of newModels) kinds.set(m.category, (kinds.get(m.category) ?? 0) + 1);

  const tierModels = models.filter((m) => m.puchoTier);
  const tierMoves = moves.filter((m) => m.model.puchoTier);
  const tierMove = biggest([...tierMoves]);

  const ended = models.filter((m) => inWeek(m.endDate));
  const endDates = new Set(ended.map((m) => m.endDate));
  const goodbyes = { ...group(ended), date: endDates.size === 1 ? ended[0].endDate : null };

  const upcoming = models
    .filter((m) => m.endDate && m.endDate > week.to)
    .sort((a, b) => (a.endDate ?? "").localeCompare(b.endDate ?? ""));
  const nextDate = upcoming[0]?.endDate ?? null;
  const onNextDate = upcoming.filter((m) => m.endDate === nextDate);
  const comingUp = nextDate
    ? {
        ...group(onNextDate),
        date: nextDate,
        provider: providerName(onNextDate[0]),
      }
    : null;

  return {
    week,
    tracked: models.length,
    newModels,
    changedCount,
    drop,
    rise,
    busiest,
    newKinds: [...kinds]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    tierMove,
    tierModelCount: group(tierModels).entries.length,
    tierMovedCount: group(tierMoves.map((m) => m.model)).entries.length,
    goodbyes,
    comingUp,
  };
}
