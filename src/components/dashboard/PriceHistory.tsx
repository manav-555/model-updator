import { useState, type PointerEvent } from "react";
import {
  dayNumber,
  formatDate,
  formatUsd,
  type Model,
  type PricePoint,
} from "@/lib/model-insights";
import { categoryStyle } from "./categories";
import { useWidth } from "./parts";

const HEIGHT = 168;
const BASE = HEIGHT - 26;
const LABEL_GAP = 16;

const SERIES = [
  { key: "output", label: "Output", width: 4, dash: undefined },
  { key: "input", label: "Input", width: 3, dash: undefined },
  { key: "cache", label: "Cached", width: 2, dash: "5 5" },
] as const;

type SeriesKey = (typeof SERIES)[number]["key"];

/** Moves labels up just enough that they never overlap, keeping their order. */
function spreadLabels<T extends { y: number }>(labels: T[]): T[] {
  const sorted = labels.map((l) => ({ ...l })).sort((a, b) => b.y - a.y);
  for (let i = 1; i < sorted.length; i++) {
    sorted[i].y = Math.min(sorted[i].y, sorted[i - 1].y - LABEL_GAP);
  }
  return sorted;
}

export function PriceHistory({ model, points }: { model: Model; points: PricePoint[] }) {
  const [ref, width] = useWidth<SVGSVGElement>();
  const [active, setActive] = useState<number | null>(null);

  const plotWidth = width - 58;
  const first = points[0];
  const last = points[points.length - 1];
  const span = dayNumber(last.date) - dayNumber(first.date) || 1;
  const max = Math.max(...points.flatMap((p) => [p.input, p.output, p.cache ?? 0])) * 1.06 || 1;
  const x = (p: PricePoint) => ((dayNumber(p.date) - dayNumber(first.date)) / span) * plotWidth;
  const y = (value: number | null) => BASE - ((value ?? 0) / max) * (HEIGHT - 38);
  const line = (key: SeriesKey) => points.map((p) => `${x(p)} ${y(p[key])}`).join("L");

  const fill = categoryStyle(model.category).color;
  const stroke: Record<SeriesKey, string> = {
    output: fill,
    input: "var(--ink)",
    cache: "var(--sub)",
  };
  const shown = SERIES.filter((s) => points.some((p) => p[s.key]));
  const labels = spreadLabels(shown.map((s) => ({ ...s, y: y(last[s.key]) })));
  const current = active === null ? null : points[active];

  function handleMove(event: PointerEvent<SVGSVGElement>) {
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p) - offset) < Math.abs(x(points[nearest]) - offset)) nearest = i;
    });
    setActive(nearest);
  }

  return (
    <>
      <svg
        ref={ref}
        className="price-chart"
        height={HEIGHT}
        role="img"
        aria-label={`Price from ${formatDate(first.date)} to ${formatDate(last.date)}`}
        onPointerMove={handleMove}
        onPointerDown={handleMove}
        onPointerLeave={() => setActive(null)}
      >
        {width > 0 && (
          <>
            {shown.some((s) => s.key === "output") && (
              <path
                d={`M0 ${BASE}L${line("output")}L${plotWidth} ${BASE}z`}
                className="chart-line"
                fill={fill}
                opacity=".28"
              />
            )}
            {shown.map((s) => (
              <path
                key={s.key}
                className="chart-line"
                d={`M${line(s.key)}`}
                fill="none"
                stroke={stroke[s.key]}
                strokeWidth={s.width}
                strokeDasharray={s.dash}
                strokeLinejoin="round"
              />
            ))}
            {current && (
              // The wrapper moves with a CSS transition, so the line glides between days
              <g className="chart-cursor" style={{ transform: `translateX(${x(current)}px)` }}>
                <line y1="0" y2={BASE} stroke="var(--sub)" />
                {shown.map((s) => (
                  <g key={s.key} className="chart-cursor" style={{ transform: `translateY(${y(current[s.key])}px)` }}>
                    <circle className="chart-dot" r="5" fill={stroke[s.key]} stroke="var(--card)" strokeWidth="2" />
                  </g>
                ))}
              </g>
            )}
            {labels.map((l) => (
              <text key={l.key} x={plotWidth + 9} y={l.y + 5}>
                {l.label}
              </text>
            ))}
            <text y={HEIGHT - 6}>{formatDate(first.date)}</text>
            <text x={plotWidth} y={HEIGHT - 6} textAnchor="end">
              {formatDate(last.date)}
            </text>
          </>
        )}
      </svg>
      <p className="chart-reading">
        {current
          ? `${formatDate(current.date)}: ${shown
              .map((s) => `${s.label.toLowerCase()} ${formatUsd(current[s.key] ?? 0)}`)
              .join(", ")}`
          : "Point at the chart to read a day"}
      </p>
    </>
  );
}
