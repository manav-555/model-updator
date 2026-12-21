import { useState } from "react";
import type { Filters, Model, SortKey } from "@/lib/model-insights";
import { categoryStyle } from "./categories";
import { LastChange, Logo, ModelTags, Price } from "./parts";

export const PAGE_SIZE = 20;

interface ModelTableProps {
  models: Model[];
  total: number;
  limit: number;
  today: string;
  filters: Filters;
  sort: { key: SortKey; direction: 1 | -1 };
  selectedSlug: string | null;
  picked: string[];
  onSort: (key: SortKey) => void;
  onOpen: (slug: string) => void;
  onPick: (slug: string) => void;
  onMore: () => void;
  onClear: () => void;
}

export function ModelTable(props: ModelTableProps) {
  const { models, total, limit, today, filters, sort, selectedSlug, picked } = props;
  const { onSort, onOpen, onPick, onMore, onClear } = props;

  if (models.length === 0) {
    return (
      <div className="panel message">
        <h2>No models match</h2>
        <p>Try a shorter search or remove a filter.</p>
        <button type="button" className="btn" onClick={onClear}>
          Clear filters
        </button>
      </div>
    );
  }

  const isFiltered = Object.values(filters).some(Boolean) || sort.key !== "recent";
  const sortHeader = (key: SortKey, label: string, className?: string) => {
    const active = sort.key === key;
    const ascending = sort.direction === 1;
    return (
      <th
        scope="col"
        className={className}
        aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}
      >
        <button type="button" onClick={() => onSort(key)}>
          {label}
          {active ? (ascending ? " ↑" : " ↓") : ""}
        </button>
      </th>
    );
  };

  return (
    <div className="panel">
      <div className="table-head">
        <span aria-live="polite">
          {models.length} of {total} models
        </span>
        {isFiltered ? (
          <button type="button" className="text-btn" onClick={onClear}>
            Clear filters
          </button>
        ) : (
          <span>Recently changed first</span>
        )}
      </div>
      <table className="data-table models-table">
        <thead>
          <tr>
            <th scope="col" className="pick" aria-label="Compare" />
            {sortHeader("name", "Model")}
            {sortHeader("input", "Input", "num")}
            {sortHeader("output", "Output", "num")}
            <th scope="col" className="num">
              Trend
            </th>
            {sortHeader("change", "Last change", "num")}
          </tr>
        </thead>
        <tbody>
          {models.slice(0, limit).map((m) => (
            <tr
              key={m.id}
              className={m.slug === selectedSlug ? "selected" : undefined}
              onClick={() => onOpen(m.slug)}
            >
              <td className="pick" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  aria-label={`Compare ${m.name}`}
                  checked={picked.includes(m.slug)}
                  onChange={() => onPick(m.slug)}
                />
              </td>
              <td className="name-cell">
                <div className="model-cell">
                  <Logo model={m} />
                  <div>
                    <button type="button" className="model-name">
                      {m.name}
                    </button>
                    <ModelTags model={m} />
                  </div>
                </div>
              </td>
              <td className="num input-cell">
                <b>
                  <FlashPrice model={m} value={m.latestInput} />
                </b>
              </td>
              <td className="num output-cell">
                <b>
                  <FlashPrice model={m} value={m.latestOutput} />
                </b>
              </td>
              <td className="num trend-cell">
                <TrendLine model={m} />
              </td>
              <td className="num change-cell">
                <LastChange model={m} today={today} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {models.length > limit && (
        <button type="button" className="btn show-more" onClick={onMore}>
          Show {Math.min(PAGE_SIZE, models.length - limit)} more
        </button>
      )}
    </div>
  );
}

/** Flashes red when the price rises and green when it drops, after a refresh brings a new value. */
function FlashPrice({ model, value }: { model: Model; value: number | null }) {
  const [seen, setSeen] = useState(value);
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  if (value !== seen) {
    setSeen(value);
    setFlash((value ?? 0) > (seen ?? 0) ? "up" : "down");
  }
  // The key restarts the animation when the price changes twice in a row
  return (
    <span key={value} className={flash ? `flash-${flash}` : undefined}>
      <Price model={model} value={value} />
    </span>
  );
}

function TrendLine({ model }: { model: Model }) {
  if (model.noPrice || model.history.length < 2) return null;
  const side = model.lastChange?.main ?? (model.latestOutput ? "output" : "input");
  const values = model.history.map((p) => p[side]);
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const line = values
    .map((v, i) => {
      const x = 2 + (i / (values.length - 1)) * 84;
      const y = range ? 27 - ((v - min) / range) * 22 : 16;
      return `${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("L");
  const color = range ? categoryStyle(model.category).color : "var(--line)";

  return (
    <svg className="trend" viewBox="0 0 88 32" aria-hidden="true">
      {range > 0 && <path d={`M2 32L${line}L86 32z`} fill={color} opacity=".22" />}
      <path
        d={`M${line}`}
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
