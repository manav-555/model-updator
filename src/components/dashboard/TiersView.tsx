import { PUCHO_TIERS } from "@/lib/categorize";
import { formatDate, formatUsd, replacementLabel, type Model } from "@/lib/model-insights";
import { CATEGORY_NAMES, categoryStyle } from "./categories";
import { colorVar, Icon, Logo, RingArcs } from "./parts";

interface TiersViewProps {
  models: Model[];
  onOpen: (slug: string) => void;
}

/** A full ring means this many days or more */
const FULL_RING_DAYS = 120;

export function TiersView({ models, onOpen }: TiersViewProps) {
  const inTiers = models.filter((m) => m.puchoTier);
  const atRisk = inTiers.filter((m) => m.retired || m.ending).length;
  const categories = [...new Set([...CATEGORY_NAMES, ...inTiers.map((m) => m.category)])].filter(
    (c) => inTiers.some((m) => m.category === c)
  );

  return (
    <main className="wrap">
      <div className="page-title">
        <h1>
          {atRisk} of {inTiers.length} Pucho tier models are retired or ending
        </h1>
        <p>The number in each ring is days left. Open a model to see its price history.</p>
      </div>
      <div className="tier-cards">
        {categories.map((category) => (
          <TierCard
            key={category}
            category={category}
            models={inTiers.filter((m) => m.category === category)}
            onOpen={onOpen}
          />
        ))}
      </div>
    </main>
  );
}

function TierCard({ category, models, onOpen }: TiersViewProps & { category: string }) {
  const { label, color, icon } = categoryStyle(category);
  const hasOffice = models.some((m) => m.puchoTier === "Pucho Office");
  const officeOnly = models.every((m) => m.puchoTier === "Pucho Office");

  // Office stands apart from Lite, Pro and Max, so it only gets a column where it is used
  const columns = officeOnly
    ? models.map((m) => ({ key: m.id, title: "Office", list: [m] }))
    : PUCHO_TIERS.filter((t) => t !== "Pucho Office" || hasOffice).map((t) => ({
        key: t,
        title: t.replace("Pucho ", ""),
        list: models.filter((m) => m.puchoTier === t),
      }));

  return (
    <section className="tier-card" style={colorVar(color)}>
      <h2>
        <span className="dot">
          <Icon>{icon}</Icon>
        </span>
        {label}
      </h2>
      <div className={`tier-columns ${officeOnly || hasOffice ? "tier-columns-two" : ""}`}>
        {columns.map((column) => (
          <div key={column.key}>
            <h3>{column.title}</h3>
            {column.list.map((m) => (
              <TierSlot key={m.id} model={m} onOpen={onOpen} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

function endLabel(m: Model): string {
  if (m.retired) return m.endDate ? `Retired ${formatDate(m.endDate)}` : "Retired";
  if (m.endDate) return `Ends ${formatDate(m.endDate)}`;
  return m.ending ? "Ending, no date yet" : "No end date";
}

function TierSlot({ model: m, onOpen }: { model: Model; onOpen: (slug: string) => void }) {
  const price = [
    m.latestInput && `In ${formatUsd(m.latestInput)}`,
    m.latestOutput && `Out ${formatUsd(m.latestOutput)}`,
  ].filter(Boolean);

  return (
    <button type="button" className="tier-slot" onClick={() => onOpen(m.slug)}>
      <span className="tier-slot-top">
        <Logo model={m} />
        <DaysRing model={m} />
      </span>
      <strong>{m.shortName}</strong>
      <small className="text-sub">{price.length ? price.join(", ") : "Price unknown"}</small>
      <small>
        <b className={m.retired ? "text-up" : m.ending ? "text-warn" : "text-down"}>
          {endLabel(m)}
        </b>
      </small>
      {(m.retired || m.ending) && (
        <small className="text-sub">{replacementLabel(m, "Next:", "No replacement listed")}</small>
      )}
    </button>
  );
}

function DaysRing({ model: m }: { model: Model }) {
  const days = m.retired ? null : m.daysLeft;
  const color = m.retired
    ? "#E4473A"
    : !m.ending
      ? "#22B98A"
      : days !== null && days > 30
        ? "#6F8DFF"
        : "#F08A24";
  const share = days === null ? 1 : Math.min(1, days / FULL_RING_DAYS);
  const mark = { stroke: "var(--ink)", strokeWidth: 10, strokeLinecap: "round" as const };

  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="48" fill="none" stroke="var(--soft)" strokeWidth="15" />
      <RingArcs width={15} parts={[{ share, color }]} />
      {m.retired ? (
        <path d="M44 44l32 32M76 44L44 76" {...mark} />
      ) : m.ending ? (
        <text x="60" y="73" textAnchor="middle">
          {days ?? "?"}
        </text>
      ) : (
        <path d="M40 62l14 14 27-30" fill="none" strokeLinejoin="round" {...mark} />
      )}
    </svg>
  );
}
