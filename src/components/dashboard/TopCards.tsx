import { useEffect, useState } from "react";
import {
  formatDate,
  formatDaysAgo,
  formatPct,
  formatUsd,
  unitLabel,
  type Model,
  type PriceChange,
  type ShowFilter,
  type Side,
} from "@/lib/model-insights";
import { hasLogo, Logo, RingArcs, useWidth } from "./parts";

interface TopCardsProps {
  models: Model[];
  today: string;
  onOpen: (slug: string) => void;
  onShow: (show: ShowFilter) => void;
  onTiers: () => void;
}

type Mover = { model: Model; change: PriceChange };

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export function TopCards({ models, today, onOpen, onShow, onTiers }: TopCardsProps) {
  // Newest day first, so these cards still have something to say before today's sync
  const movers: Mover[] = models
    .flatMap((model) =>
      model.lastChange && !model.lastChange.suspicious ? [{ model, change: model.lastChange }] : []
    )
    .sort(
      (a, b) =>
        b.change.date.localeCompare(a.change.date) ||
        Math.abs(b.change.pct) - Math.abs(a.change.pct)
    );
  const changedToday = movers.filter((m) => m.change.date === today).length;

  const newModels = models.filter((m) => m.newThisWeek);
  const newByProvider = [
    ...new Map(newModels.filter(hasLogo).map((m) => [m.provider, m])).values(),
  ].slice(0, 10);

  const inTiers = models.filter((m) => m.puchoTier);
  const retired = inTiers.filter((m) => m.retired).length;
  const ending = inTiers.filter((m) => m.ending).length;
  const healthy = inTiers.length - retired - ending;

  const upcoming = models
    .filter((m) => m.ending && m.daysLeft !== null)
    .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
  const next = upcoming[0];
  const nextCount = upcoming.filter((m) => m.endDate === next?.endDate).length;

  return (
    <div className="cards">
      {movers[0] ? (
        <HeroCard mover={movers[0]} today={today} onOpen={onOpen} />
      ) : (
        <button type="button" className="card card-hero" onClick={() => onShow("")}>
          <h1>No recent price changes</h1>
          <p>{models.length} models are being tracked</p>
        </button>
      )}

      <button
        type="button"
        className="card card-today"
        onClick={() => onShow(changedToday ? "today" : "")}
      >
        <h2>
          {changedToday
            ? `${changedToday} ${plural(changedToday, "model", "models")} changed price today`
            : "No price changes today"}
        </h2>
        <ul className="mover-list">
          {movers.slice(0, changedToday ? Math.min(4, changedToday) : 4).map(({ model, change }) => (
            <li key={model.id}>
              <Logo model={model} size="small" />
              <span className="mover-name">{model.shortName}</span>
              <span>
                {change.pct < 0 ? "↓" : "↑"} {formatPct(change.pct)}
                {changedToday ? "" : `, ${formatDaysAgo(change.date, today)}`}
              </span>
            </li>
          ))}
        </ul>
      </button>

      <button type="button" className="card card-new" onClick={() => onShow("new")}>
        <h2>
          {newModels.length} new {plural(newModels.length, "model", "models")} this week
        </h2>
        <span className="logo-row">
          {newByProvider.map((m) => (
            <Logo key={m.id} model={m} />
          ))}
        </span>
      </button>

      <button type="button" className="card card-tiers" onClick={onTiers}>
        <span className="card-row">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {inTiers.length > 0 && (
              <RingArcs
                width={19}
                parts={[
                  { share: healthy / inTiers.length, color: "#FFFFFF" },
                  { share: ending / inTiers.length, color: "#14162B" },
                  { share: retired / inTiers.length, color: "#C22B1E" },
                ].filter((p) => p.share > 0)}
              />
            )}
            <text x="60" y="69" textAnchor="middle">
              {inTiers.length}
            </text>
          </svg>
          <span>
            <h2>
              {healthy} of {inTiers.length} Pucho tier models have no end date
            </h2>
            <p>
              {ending} {plural(ending, "is", "are")} ending and {retired}{" "}
              {plural(retired, "is", "are")} already retired
            </p>
          </span>
        </span>
      </button>

      <button type="button" className="card card-next" onClick={() => onShow(next ? "soon" : "")}>
        {next?.endDate ? (
          <span className="card-row">
            <span className="calendar">
              <span>{formatDate(next.endDate, { month: "short" })}</span>
              {formatDate(next.endDate, { day: "numeric" })}
            </span>
            <span>
              <h2>
                {nextCount} {plural(nextCount, "model shuts", "models shut")} down next
              </h2>
              <p>
                {next.daysLeft} {plural(next.daysLeft ?? 0, "day", "days")} to go
              </p>
            </span>
          </span>
        ) : (
          <h2>No shutdowns are scheduled</h2>
        )}
      </button>
    </div>
  );
}

function HeroCard({
  mover: { model, change },
  today,
  onOpen,
}: {
  mover: Mover;
  today: string;
  onOpen: (slug: string) => void;
}) {
  const moved = change[change.main];
  const when = formatDaysAgo(change.date, today);
  return (
    <button type="button" className="card card-hero" onClick={() => onOpen(model.slug)}>
      <Logo model={model} size="large" />
      <h1>
        {model.shortName} {change.main} price {change.pct > 0 ? "rose" : "fell"}{" "}
        {formatPct(change.pct)} {/^\d/.test(when) ? `on ${when}` : when}
      </h1>
      <p>
        {formatUsd(moved.from)} to {formatUsd(moved.to)} {unitLabel(model)}
      </p>
      <HeroChart model={model} side={change.main} />
    </button>
  );
}

const CHART_HEIGHT = 170;
const PLAYED_KEY = "hero-chart-played";

/** True only the first time the chart appears in this browser tab. */
function useFirstShowing(): boolean {
  const [first] = useState(() => {
    try {
      return !sessionStorage.getItem(PLAYED_KEY);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!first) return;
    try {
      sessionStorage.setItem(PLAYED_KEY, "1");
    } catch {
      // Without storage the chart simply animates on every showing
    }
  }, [first]);
  return first;
}

function HeroChart({ model, side }: { model: Model; side: Side }) {
  const [ref, width] = useWidth<SVGSVGElement>();
  const animate = useFirstShowing();
  const points = model.history;
  const max = Math.max(...points.map((p) => p[side])) || 1;
  const x = (i: number) => 22 + (i / Math.max(1, points.length - 1)) * (width - 104);
  // Bottom 40px stays clear so the line never runs through the date labels
  const y = (value: number) => CHART_HEIGHT - 40 - (value / max) * (CHART_HEIGHT - 78);
  const line = points.map((p, i) => `${x(i)} ${y(p[side])}`).join("L");
  const last = points[points.length - 1];
  const endX = x(points.length - 1);
  const endY = y(last[side]);
  const startY = y(points[0][side]);

  return (
    <svg
      ref={ref}
      className={`hero-chart ${animate ? "hero-chart-animate" : ""}`}
      style={{ height: CHART_HEIGHT }}
      aria-hidden="true"
    >
      {width > 0 && (
        <>
          <g className="hero-line">
            <path
              d={`M0 ${CHART_HEIGHT}V${startY}L${line}L${width} ${endY}V${CHART_HEIGHT}z`}
              fill="#1C43DB"
            />
            <path
              d={`M0 ${startY}L${line}`}
              fill="none"
              stroke="#FFCB3D"
              strokeWidth="5"
              strokeLinejoin="round"
            />
          </g>
          {animate && (
            <circle
              className="hero-pulse"
              cx={endX}
              cy={endY}
              r="9"
              fill="none"
              stroke="#FFCB3D"
              strokeWidth="3"
            />
          )}
          <circle
            className="hero-dot"
            cx={endX}
            cy={endY}
            r="9"
            fill="#FFCB3D"
            stroke="#fff"
            strokeWidth="3"
          />
          <text className="hero-price" x={endX + 16} y={endY - 10}>
            {formatUsd(last[side])}
          </text>
          <text x="22" y={CHART_HEIGHT - 12}>
            {formatDate(points[0].date)}
          </text>
          <text x={endX} y={CHART_HEIGHT - 12} textAnchor="middle">
            {formatDate(last.date)}
          </text>
        </>
      )}
    </svg>
  );
}
