import { useEffect, useRef, useState } from "react";
import { PUCHO_TIERS } from "@/lib/categorize";
import {
  dailyHistory,
  formatContext,
  formatDate,
  formatPct,
  formatUsd,
  replacementLabel,
  unitLabel,
  type Model,
  type PricePoint,
} from "@/lib/model-insights";
import { categoryStyle } from "./categories";
import { colorVar, FromTo, Logo, ModelTags, Price } from "./parts";
import { PriceHistory } from "./PriceHistory";

const RANGES = [
  { key: "7d", label: "7D" },
  { key: "1m", label: "1M" },
  { key: "3m", label: "3M" },
  { key: "1y", label: "1Y" },
  { key: "all", label: "All" },
] as const;

type Range = (typeof RANGES)[number]["key"];

interface ModelDetailsProps {
  model: Model;
  open: boolean;
  picked: boolean;
  onClose: () => void;
  onPick: (slug: string) => void;
  onTierChange: (model: Model, tier: string | null) => Promise<void>;
}

export function ModelDetails(props: ModelDetailsProps) {
  const { model, open, picked, onClose, onPick, onTierChange } = props;
  const [range, setRange] = useState<Range>("1m");
  const [saving, setSaving] = useState(false);
  const { points, loading, failed } = useHistory(model, range);
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Start each model at the top. On small screens the panel covers the page, so move focus in.
  useEffect(() => {
    panelRef.current?.scrollTo(0, 0);
    if (open && closeRef.current?.getClientRects().length) closeRef.current.focus();
  }, [open, model.slug]);

  async function changeTier(value: string) {
    setSaving(true);
    await onTierChange(model, value || null);
    setSaving(false);
  }

  return (
    <aside
      ref={panelRef}
      className={`panel details ${open ? "open" : ""}`}
      aria-label="Model details"
    >
      <div className="details-head" style={colorVar(categoryStyle(model.category).color)}>
        <button ref={closeRef} type="button" className="btn details-close" onClick={onClose}>
          Back to models
        </button>
        <Logo model={model} size="large" />
        <h2>{model.name}</h2>
        <ModelTags model={model} />
      </div>

      <div className="details-body">
        <dl className="price-boxes">
          <div>
            <dt>Input</dt>
            <dd>
              <Price model={model} value={model.latestInput} />
            </dd>
          </div>
          <div>
            <dt>Output</dt>
            <dd>
              <Price model={model} value={model.latestOutput} />
            </dd>
          </div>
          <div>
            <dt>Cached</dt>
            <dd>
              {model.latestCacheRead ? (
                formatUsd(model.latestCacheRead)
              ) : (
                <span className="text-sub">–</span>
              )}
            </dd>
          </div>
        </dl>
        {!model.noPrice && <p className="price-unit">Price {unitLabel(model)}</p>}

        {(model.retired || model.ending) && <ShutdownNote model={model} />}
        {model.warnings.length > 0 && (
          <div className="note">
            <b>Double-check this price</b>
            <br />
            {model.warnings.join(" ")}
          </div>
        )}

        <div className="history-head">
          <h3>Price history</h3>
          {!model.noPrice && (
            <div className="ranges" role="group" aria-label="Chart period">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  aria-pressed={range === r.key}
                  onClick={() => setRange(r.key)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {model.noPrice ? (
          <p className="text-sub">No prices recorded.</p>
        ) : loading && points.length < 2 ? (
          <div className="chart-skeleton shimmer" role="status" aria-label="Loading price history" />
        ) : points.length < 2 ? (
          <p className="text-sub">
            There is only one day of prices so far. The chart appears after the next daily check.
          </p>
        ) : (
          // chart-draw starts when the chosen period arrives, so the line draws the new data, not the stale days
          <div className={loading ? "chart-wrap chart-loading" : "chart-wrap chart-draw"} aria-busy={loading}>
            <PriceHistory key={`${model.slug}-${range}`} model={model} points={points} />
          </div>
        )}
        {failed && (
          <p className="text-warn">Could not load this period, so this shows recent days only.</p>
        )}
        {model.changes.length > 0 && <RecentChanges model={model} />}

        <h3>Details</h3>
        <dl className="facts">
          <dt>Provider</dt>
          <dd>{model.provider}</dd>
          <dt>
            <label htmlFor="details-tier">Pucho tier</label>
          </dt>
          <dd>
            <select
              id="details-tier"
              className="field"
              value={model.puchoTier ?? ""}
              disabled={saving}
              onChange={(e) => changeTier(e.target.value)}
            >
              <option value="">Not assigned</option>
              {PUCHO_TIERS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </dd>
          <dt>Context</dt>
          <dd>{formatContext(model.contextLength)}</dd>
          {model.modality && (
            <>
              <dt>Works with</dt>
              <dd>{model.modality.replace(/->/g, " to ").replace(/\+/g, ", ")}</dd>
            </>
          )}
          <dt>Price source</dt>
          <dd>{model.source.toLowerCase().replace(/_/g, " ")}</dd>
          <dt>Model ID</dt>
          <dd>{model.slug}</dd>
        </dl>
        <button
          type="button"
          className="btn btn-main details-compare"
          onClick={() => onPick(model.slug)}
        >
          {picked ? "Remove from compare" : "Add to compare"}
        </button>
      </div>
    </aside>
  );
}

function ShutdownNote({ model }: { model: Model }) {
  const date =
    model.endDate &&
    formatDate(model.endDate, { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className={`note ${model.retired ? "note-bad" : ""}`}>
      <b>
        {model.retired
          ? `Retired${date ? ` on ${date}` : ""}`
          : date
            ? `Shuts down on ${date}`
            : "Shutdown announced, no date yet"}
      </b>
      <br />
      {replacementLabel(model, "Replace with", "No replacement listed yet")}
      {model.deprecationSource?.startsWith("https://") && (
        <>
          <br />
          <a href={model.deprecationSource} target="_blank" rel="noreferrer">
            See the provider&apos;s notice
          </a>
        </>
      )}
    </div>
  );
}

function RecentChanges({ model }: { model: Model }) {
  return (
    <ul className="change-list">
      {model.changes.slice(0, 3).map((change) => (
        <li key={change.date}>
          <span className="text-sub">{formatDate(change.date)}</span>
          <div>
            {(["input", "output"] as const).map((side) => {
              const { pct } = change[side];
              if (pct === null) return null;
              return (
                <div key={side}>
                  {side === "input" ? "In" : "Out"} <FromTo change={change[side]} />{" "}
                  <span className={pct < 0 ? "text-down" : "text-up"}>
                    {pct < 0 ? "↓" : "↑"} {formatPct(pct)}
                  </span>
                </div>
              );
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

interface Snapshot {
  date: string;
  input: number;
  output: number;
  cacheRead: number | null;
}

/** Shows the recent days already loaded with the list until the chosen period arrives. */
function useHistory(
  model: Model,
  range: Range
): { points: PricePoint[]; loading: boolean; failed: boolean } {
  const [result, setResult] = useState<{ key: string; points: PricePoint[] | null } | null>(null);
  const key = `${model.id}:${range}`;
  const sample = model.source === "SAMPLE"; // login-background data has no history to fetch

  useEffect(() => {
    if (sample) return;
    let cancelled = false;
    fetch(`/api/models/${model.id}?range=${range}`, { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`History request failed: ${res.status}`);
        return res.json();
      })
      .then((json: { snapshots: Snapshot[] }) => {
        if (cancelled) return;
        const points = json.snapshots.map(({ date, input, output, cacheRead }) => ({
          date,
          input,
          output,
          cache: cacheRead,
        }));
        setResult({ key, points: dailyHistory(points) });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        setResult({ key, points: null });
      });
    return () => {
      cancelled = true;
    };
  }, [model.id, range, key, sample]);

  const loaded = result?.key === key ? result : null;
  return {
    points: loaded?.points ?? model.history,
    loading: loaded === null && !sample,
    failed: loaded !== null && loaded.points === null,
  };
}
