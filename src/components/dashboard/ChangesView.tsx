import { formatDate, type Model, type PriceChange, type SideChange } from "@/lib/model-insights";
import { CategoryChip, ChangePill, FromTo, Logo } from "./parts";

interface ChangesViewProps {
  models: Model[];
  today: string;
  onOpen: (slug: string) => void;
}

const DAYS_SHOWN = 7;

type Entry = { model: Model; change: PriceChange };

/** Newest day first. Within a day: biggest change first, with doubtful ones last. */
function groupByDay(models: Model[]): [string, Entry[]][] {
  const days = new Map<string, Entry[]>();
  for (const model of models) {
    for (const change of model.changes) {
      days.set(change.date, [...(days.get(change.date) ?? []), { model, change }]);
    }
  }
  for (const entries of days.values()) {
    entries.sort(
      (a, b) =>
        Number(a.change.suspicious) - Number(b.change.suspicious) ||
        Math.abs(b.change.pct) - Math.abs(a.change.pct)
    );
  }
  return [...days].sort(([a], [b]) => b.localeCompare(a)).slice(0, DAYS_SHOWN);
}

export function ChangesView({ models, today, onOpen }: ChangesViewProps) {
  const days = groupByDay(models);

  return (
    <main className="wrap">
      <div className="page-title">
        <h1>Every price change, day by day</h1>
        <p>
          Grey is the old price. Coral went up and green went down. Shows the last {DAYS_SHOWN} days
          that had a change.
        </p>
      </div>
      <div className="change-days">
        {days.length === 0 && (
          <div className="panel message">
            <h2>No price changes yet</h2>
            <p>Changes appear here after a price check finds one.</p>
          </div>
        )}
        {days.map(([day, entries]) => (
          <section key={day}>
            <h2>
              {day === today
                ? "Today"
                : formatDate(day, { weekday: "long", day: "numeric", month: "long" })}
            </h2>
            <div className="change-grid">
              {entries.map(({ model, change }) => (
                <button
                  key={model.id}
                  type="button"
                  className="change-card"
                  onClick={() => onOpen(model.slug)}
                >
                  <span className="model-cell">
                    <Logo model={model} />
                    <span className="model-tags">
                      <strong className="model-name">{model.shortName}</strong>
                      <CategoryChip category={model.category} />{" "}
                      {change.suspicious && <span className="pill pill-warn">Check price</span>}
                    </span>
                  </span>
                  <PriceBars label="Input" change={change.input} />
                  <PriceBars label="Output" change={change.output} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}

function PriceBars({ label, change }: { label: string; change: SideChange }) {
  const { from, to, pct } = change;
  if (pct === null) return null;
  const max = Math.max(from, to);
  return (
    <span className="price-bars">
      <span>{label}</span>
      <span>
        <span className="bar" style={{ width: `${(from / max) * 100}%` }} />
        <span
          className={`bar ${pct < 0 ? "bar-down" : "bar-up"}`}
          style={{ width: `${(to / max) * 100}%` }}
        />
      </span>
      <ChangePill pct={pct} />
      <span className="price-bars-text">
        <FromTo change={change} />
      </span>
    </span>
  );
}
