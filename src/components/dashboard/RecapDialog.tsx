import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  dayNumber,
  formatDate,
  formatPct,
  formatUsd,
  replacementLabel,
  unitLabel,
  type Model,
} from "@/lib/model-insights";
import {
  buildWeeklyRecap,
  LAST_WEEKLY_DAY,
  weekOf,
  type RecapMove,
  type RecapWeek,
  type WeeklyRecap,
} from "@/lib/weekly-recap";
import { categoryStyle } from "./categories";
import { logoFile } from "./parts";

/** Slides are drawn at this size and scaled to the screen; the download is 1080 x 1920. */
const SLIDE_W = 432;
const SLIDE_H = 768;
const DOWNLOAD_SCALE = 1080 / SLIDE_W;

const COLORS = {
  blue: "#2f5bff",
  coral: "#ff7a66",
  sun: "#ffcb3d",
  mint: "#3ddba9",
  pink: "#ff9ccb",
  night: "#14162b",
  light: "#eef1ff",
};

interface Slide {
  key: string;
  background: string;
  dark: boolean;
  body: ReactNode;
}

interface RecapDialogProps {
  models: Model[];
  weeks: RecapWeek[];
  initialWeek: RecapWeek;
  onClose: () => void;
}

export function RecapDialog({ models, weeks, initialWeek, onClose }: RecapDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const slideRef = useRef<HTMLDivElement>(null);
  const [weekFrom, setWeekFrom] = useState(initialWeek.from);
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const scale = useSlideScale();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const week = weeks.find((w) => w.from === weekFrom) ?? initialWeek;
  const recap = useMemo(() => buildWeeklyRecap(models, week), [models, week]);
  const slides = useMemo(() => recapSlides(recap), [recap]);
  const slide = slides[Math.min(index, slides.length - 1)];
  const last = index >= slides.length - 1;

  const go = (step: number) => setIndex((i) => Math.max(0, Math.min(slides.length - 1, i + step)));

  async function download() {
    const node = slideRef.current;
    if (!node) return;
    setSaving(true);
    // Save the finished slide: no entrance animation, and at full size rather than scaled to the screen
    node.dataset.exporting = "";
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(node, {
        pixelRatio: DOWNLOAD_SCALE,
        width: SLIDE_W,
        height: SLIDE_H,
        style: { transform: "none" },
        filter: (child) => !(child instanceof HTMLElement && child.dataset.noExport !== undefined),
      });
      const link = document.createElement("a");
      link.href = url;
      link.download = `modelpulse-week-${week.number}-${index + 1}-${slide.key}.png`;
      link.click();
    } catch (err) {
      console.error(err);
    } finally {
      delete node.dataset.exporting;
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className="recap"
      aria-label={`Week ${week.number} recap`}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLSelectElement) return;
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
    >
      <div className="recap-bar">
        <label className="recap-week">
          <span className="sr-only">Week</span>
          <select
            className="field"
            value={week.from}
            onChange={(e) => {
              setWeekFrom(e.target.value);
              setIndex(0);
            }}
          >
            {weeks.map((w) => (
              <option key={w.from} value={w.from}>
                Week {w.number}: {weekRange(w)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>

      <div className="recap-stage" style={{ width: SLIDE_W * scale, height: SLIDE_H * scale }}>
        <div
          ref={slideRef}
          key={`${week.from}-${slide.key}`}
          className={`recap-slide ${slide.dark ? "recap-slide-dark" : ""}`}
          style={{ background: slide.background, transform: `scale(${scale})` }}
          aria-live="polite"
        >
          <div className="recap-progress" aria-hidden="true">
            {slides.map((s, i) => (
              <span key={s.key} className={i <= index ? "done" : undefined} />
            ))}
          </div>
          <div className="recap-top">
            <span>ModelPulse</span>
            <span>Week {week.number} recap</span>
          </div>
          {slide.body}
          <button
            type="button"
            className="recap-tap recap-tap-back"
            aria-label="Previous slide"
            disabled={index === 0}
            data-no-export
            onClick={() => go(-1)}
          />
          <button
            type="button"
            className="recap-tap recap-tap-next"
            aria-label="Next slide"
            disabled={last}
            data-no-export
            onClick={() => go(1)}
          />
        </div>
      </div>

      <div className="recap-controls">
        <button type="button" className="btn" disabled={index === 0} onClick={() => go(-1)}>
          Back
        </button>
        <span className="recap-count">
          {index + 1} of {slides.length}
        </span>
        {last ? (
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Done
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => go(1)}>
            Next
          </button>
        )}
        <button type="button" className="btn btn-main" disabled={saving} onClick={download}>
          {saving ? "Saving…" : "Download as image"}
        </button>
      </div>
    </dialog>
  );
}

/** Fits the slide on screen, leaving room for the bars above and below it. */
function useSlideScale(): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => {
      const byHeight = (window.innerHeight - 150) / SLIDE_H;
      const byWidth = (window.innerWidth - 32) / SLIDE_W;
      setScale(Math.max(0.5, Math.min(1.1, byHeight, byWidth)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
}

/* ---------- slides ---------- */

function weekRange(week: RecapWeek): string {
  const sameMonth = week.from.slice(5, 7) === week.to.slice(5, 7);
  const start = sameMonth ? String(Number(week.from.slice(8))) : formatDate(week.from);
  return `${start} to ${formatDate(week.to)}`;
}

function longDate(date: string): string {
  return formatDate(date, { day: "numeric", month: "long" });
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function signed(pct: number): string {
  return `${pct < 0 ? "−" : "+"}${formatPct(pct)}`;
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function listNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function recapSlides(recap: WeeklyRecap): Slide[] {
  const { week } = recap;
  const slides: Slide[] = [
    {
      key: "cover",
      background: COLORS.sun,
      dark: false,
      body: (
        <>
          <div className="recap-centre">
            <p className="recap-lead">Your week in AI model prices</p>
            <h2 className="recap-huge recap-pop">
              Week
              <br />
              {week.number}
            </h2>
            <p className="recap-lead">
              {weekRange(week)} {week.to.slice(0, 4)}
            </p>
          </div>
          <p className="recap-foot">{recap.tracked} models tracked. Tap to start.</p>
        </>
      ),
    },
    {
      key: "numbers",
      background: COLORS.blue,
      dark: true,
      body: (
        <>
          <p className="recap-kicker">The week in numbers</p>
          <div className="recap-stats">
            <Stat value={recap.newModels.length} label={recap.newModels.length === 1 ? "new model arrived" : "new models arrived"} />
            <Stat value={recap.changedCount} label={recap.changedCount === 1 ? "model changed price" : "models changed price"} />
            <Stat
              value={recap.goodbyes.entries.length}
              label={recap.goodbyes.entries.length === 1 ? "model shut down" : "models shut down"}
            />
          </div>
        </>
      ),
    },
  ];

  if (recap.drop) {
    slides.push({
      key: "drop",
      background: COLORS.mint,
      dark: false,
      body: <MoveSlide title="Biggest price drop" move={recap.drop} week={week} />,
    });
  }
  if (recap.rise) {
    slides.push({
      key: "rise",
      background: COLORS.coral,
      dark: false,
      body: <MoveSlide title="Biggest price rise" move={recap.rise} week={week} />,
    });
  }

  if (recap.busiest) {
    const { name, model, models } = recap.busiest;
    const kinds = recap.newKinds
      .slice(0, 3)
      .map((k) => `${k.count} ${categoryStyle(k.category).label.toLowerCase()}`);
    slides.push({
      key: "provider",
      background: COLORS.night,
      dark: true,
      body: (
        <>
          <p className="recap-kicker">Busiest provider</p>
          <ModelName model={model} name={name} large />
          <p className="recap-text">
            launched <span className="recap-inline-num">{models.length}</span> of the week&apos;s{" "}
            {recap.newModels.length} new models
          </p>
          <ul className="recap-list">
            {models.slice(0, 5).map((m) => (
              <li key={m.id}>{m.shortName}</li>
            ))}
          </ul>
          {kinds.length > 0 && <p className="recap-foot">New models by type: {listNames(kinds)}.</p>}
        </>
      ),
    });
  }

  if (recap.tierModelCount > 0) {
    const move = recap.tierMove;
    const others = recap.tierModelCount - recap.tierMovedCount;
    slides.push({
      key: "tiers",
      background: COLORS.pink,
      dark: false,
      body: move ? (
        <>
          <p className="recap-kicker">Pucho tiers</p>
          <p className="recap-title">
            {move.pct < 0 ? `Good news for ${move.model.puchoTier}` : `${move.model.puchoTier} got pricier`}
          </p>
          <ModelName model={move.model} note={`${move.model.puchoTier} tier`} />
          <p className="recap-big recap-pop">
            {formatPct(move.pct)}
            <span>{move.pct < 0 ? "cheaper" : "pricier"}</span>
          </p>
          <PriceRows move={move} />
          <p className="recap-foot">
            {sentence(unitLabel(move.model))}.{" "}
            {recap.tierMovedCount === 1
              ? `The other ${plural(others, "tier model")} kept their price.`
              : `${recap.tierMovedCount} tier models changed price this week.`}
          </p>
        </>
      ) : (
        <>
          <p className="recap-kicker">Pucho tiers</p>
          <p className="recap-title">Steady week for Pucho tiers</p>
          <p className="recap-big recap-pop">{recap.tierModelCount}</p>
          <p className="recap-text">tier models, and none changed price</p>
        </>
      ),
    });
  }

  const { goodbyes } = recap;
  if (goodbyes.entries.length > 0) {
    const providers = new Set(goodbyes.entries.map((e) => e.model.provider));
    const providerWord = providers.size === 1 ? `${providerLabel(goodbyes.entries[0].model)} ` : "";
    const count = goodbyes.entries.length;
    slides.push({
      key: "goodbyes",
      background: COLORS.light,
      dark: false,
      body: (
        <>
          <p className="recap-kicker">Goodbyes</p>
          <p className="recap-title">
            {count === 1 ? "One" : count === 2 ? "Two" : count} {providerWord}
            {count === 1 ? "model" : "models"} shut down
            {goodbyes.date ? ` on ${formatDate(goodbyes.date)}` : " this week"}
          </p>
          <div className="recap-goodbyes">
            {goodbyes.entries.slice(0, 3).map(({ model, tiers }) => (
              <div key={model.id} className="recap-goodbye">
                <ModelName model={model} note={tiers.length ? `Was in ${listNames(tiers)}` : undefined} gone />
                <p>{replacementLabel(model, "Replaced by", "No replacement named")}</p>
              </div>
            ))}
          </div>
          {goodbyes.tiers.length > 0 && (
            <p className="recap-foot">
              {listNames(goodbyes.tiers)} {goodbyes.tiers.length === 1 ? "needs" : "need"} a new model.
            </p>
          )}
        </>
      ),
    });
  }

  const { comingUp } = recap;
  if (comingUp) {
    const count = comingUp.entries.length;
    const days = dayNumber(comingUp.date) - dayNumber(week.to);
    slides.push({
      key: "coming-up",
      background: COLORS.night,
      dark: true,
      body: (
        <>
          <p className="recap-kicker">Coming up</p>
          <p className="recap-lead">On {longDate(comingUp.date)}</p>
          <div className="recap-name">
            <RecapLogo model={comingUp.entries[0].model} />
            <p className="recap-big recap-pop" style={{ color: COLORS.coral }}>
              {count}
            </p>
          </div>
          <p className="recap-title">
            {comingUp.provider} {count === 1 ? "model shuts" : "models shut"} down
          </p>
          {comingUp.tiers.length > 0 && (
            <p className="recap-callout">
              {count === 1
                ? `It is in ${listNames(comingUp.tiers)}`
                : `Some are in Pucho tiers: ${listNames(comingUp.tiers.map((t) => t.replace(/^Pucho /, "")))}`}
            </p>
          )}
          <p className="recap-foot">
            That is {plural(days, "day")} after this week ends.
            {comingUp.tiers.length > 0 ? " Plan the switch now." : ""}
          </p>
        </>
      ),
    });
  }

  const nextWeek = weekOf(new Date((dayNumber(week.to) + 1) * 86_400_000).toISOString().slice(0, 10));
  const nextReady = new Date((dayNumber(nextWeek.to) + 1) * 86_400_000).toISOString().slice(0, 10);
  const finalWeek = week.to >= LAST_WEEKLY_DAY;
  slides.push({
    key: "end",
    background: COLORS.blue,
    dark: true,
    body: (
      <div className="recap-centre">
        <p className="recap-lead">That was week {week.number}</p>
        <h2 className="recap-huge recap-huge-small">
          {finalWeek ? "That's a wrap on 2026" : `See you ${dayNumber(nextReady) - dayNumber(nextWeek.from) === 7 ? "next Monday" : "soon"}`}
        </h2>
        <p className="recap-text">
          {finalWeek
            ? "That was the last weekly recap. From 1 January 2027 we collect the whole year for a yearly recap."
            : nextWeek.from > LAST_WEEKLY_DAY
              ? "Weekly recaps end with 2026. A yearly recap follows from 2027."
              : `The week ${nextWeek.number} recap arrives on ${longDate(nextReady)}.`}
        </p>
      </div>
    ),
  });

  return slides;
}

function providerLabel(model: Model): string {
  const prefix = model.name.match(/^([^:/]+):/)?.[1];
  if (prefix) return prefix;
  return model.provider === "openai" ? "OpenAI" : sentence(model.provider);
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <p className="recap-big recap-pop">{value}</p>
      <p className="recap-lead">{label}</p>
    </div>
  );
}

function RecapLogo({ model }: { model: Model }) {
  const file = logoFile(model);
  return (
    <span
      className="recap-logo"
      style={file ? undefined : { background: categoryStyle(model.category).color }}
      aria-hidden="true"
    >
      {file ? (
        <Image src={`/logos/${file}.svg`} alt="" width={36} height={36} unoptimized />
      ) : (
        model.shortName.slice(0, 2)
      )}
    </span>
  );
}

function ModelName({
  model,
  name,
  note,
  large,
  gone,
}: {
  model: Model;
  name?: string;
  note?: string;
  large?: boolean;
  gone?: boolean;
}) {
  return (
    <div className="recap-name">
      <RecapLogo model={model} />
      <div>
        <p className={`recap-model ${large ? "recap-model-large" : ""} ${gone ? "recap-gone" : ""}`}>
          {name ?? model.shortName}
        </p>
        {note && <p className="recap-note">{note}</p>}
      </div>
    </div>
  );
}

function PriceRows({ move }: { move: RecapMove }) {
  const rows = [move, ...(move.other ? [move.other] : [])];
  return (
    <div className="recap-prices">
      {rows.map((r) => (
        <p key={r.side}>
          <span>{sentence(r.side)}</span>
          <span>
            <span className="recap-was">{formatUsd(r.from)}</span> to <b>{formatUsd(r.to)}</b>
          </span>
        </p>
      ))}
    </div>
  );
}

function MoveSlide({ title, move, week }: { title: string; move: RecapMove; week: RecapWeek }) {
  const change = move.model.changes.find((c) => c.date >= week.from && c.date <= week.to);
  const when =
    move.timesChanged === 1 && change
      ? `${move.pct < 0 ? "Cut" : "Raised"} on ${formatDate(change.date)}.`
      : `It changed ${plural(move.timesChanged, "time")} this week.`;
  return (
    <>
      <p className="recap-kicker">{title}</p>
      <ModelName model={move.model} />
      <p className="recap-big recap-pop">{signed(move.pct)}</p>
      <MoveLine move={move} />
      <PriceRows move={move} />
      <p className="recap-foot">
        {sentence(unitLabel(move.model))}. {when}
      </p>
    </>
  );
}

function MoveLine({ move }: { move: RecapMove }) {
  const W = 376;
  const H = 120;
  const max = Math.max(...move.line.map((p) => p.value));
  const step = W / Math.max(1, move.line.length - 1);
  const points = move.line.map((p, i) => [i * step, H - 8 - (p.value / max) * (H - 24)]);
  const [lastX, lastY] = points.at(-1) ?? [0, 0];
  const first = move.line[0];
  const last = move.line.at(-1) ?? first;
  return (
    <svg
      className="recap-line"
      width={W}
      height={H + 22}
      viewBox={`0 0 ${W} ${H + 22}`}
      role="img"
      aria-label={`${sentence(move.side)} price from ${formatUsd(first.value)} on ${formatDate(first.date)} to ${formatUsd(last.value)} on ${formatDate(last.date)}`}
    >
      <line x1="0" y1={H} x2={W} y2={H} className="recap-line-base" />
      <g className="recap-line-draw">
        <polyline points={points.map((p) => p.join(",")).join(" ")} />
        <circle cx={lastX} cy={lastY} r="7" />
      </g>
      <text x="0" y={H + 18}>
        {formatDate(first.date)}
      </text>
      <text x={W} y={H + 18} textAnchor="end">
        {formatDate(last.date)}
      </text>
    </svg>
  );
}


const SEEN_KEY = "recap-seen-week";

/** Offers the newest recap on the Models page until it is played or hidden. */
export function RecapBanner({
  models,
  week,
  onPlay,
}: {
  models: Model[];
  week: RecapWeek;
  onPlay: () => void;
}) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(SEEN_KEY) === week.from;
    } catch {
      return false;
    }
  });
  const summary = useMemo(() => bannerSummary(buildWeeklyRecap(models, week)), [models, week]);
  if (hidden) return null;

  const markSeen = () => {
    try {
      localStorage.setItem(SEEN_KEY, week.from);
    } catch {}
    setHidden(true);
  };

  return (
    <section className="recap-banner" aria-label={`Week ${week.number} recap`}>
      <div className="recap-banner-art" aria-hidden="true">
        {[COLORS.sun, COLORS.blue, COLORS.mint, COLORS.coral, COLORS.pink].map((c) => (
          <span key={c} style={{ background: c }} />
        ))}
      </div>
      <div className="recap-banner-text">
        <h2>Your week {week.number} recap is ready</h2>
        <p>{summary}</p>
      </div>
      <button
        type="button"
        className="recap-banner-play"
        onClick={() => {
          markSeen();
          onPlay();
        }}
      >
        Play recap
      </button>
      <button type="button" className="recap-banner-hide" aria-label="Hide recap banner" onClick={markSeen}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </section>
  );
}

function bannerSummary(recap: WeeklyRecap): string {
  const parts = [plural(recap.newModels.length, "new model")];
  if (recap.drop) parts.push(`${recap.drop.model.shortName} cut ${formatPct(recap.drop.pct)}`);
  if (recap.tierMove) {
    parts.push(
      `${recap.tierMove.model.puchoTier} got ${formatPct(recap.tierMove.pct)} ${recap.tierMove.pct < 0 ? "cheaper" : "pricier"}`
    );
  } else if (recap.goodbyes.entries.length) {
    parts.push(plural(recap.goodbyes.entries.length, "model") + " shut down");
  }
  return `${sentence(listNames(parts))}.`;
}
