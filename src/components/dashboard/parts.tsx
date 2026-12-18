import Image from "next/image";
import { useCallback, useState, type CSSProperties, type ReactNode } from "react";
import {
  formatDate,
  formatDaysAgo,
  formatPct,
  formatUsd,
  type Model,
  type SideChange,
} from "@/lib/model-insights";
import { categoryStyle } from "./categories";

/** File in /public/logos for each provider. Others show the model's first two letters. */
const LOGOS: Record<string, string> = {
  alibaba: "alibaba",
  amazon: "aws",
  antdigital: "antgroup",
  anthropic: "claude",
  assemblyai: "assemblyai",
  "black-forest-labs": "bfl",
  bytedance: "bytedance",
  "bytedance-seed": "bytedance",
  cloudflare: "cloudflare",
  cohere: "cohere",
  deepseek: "deepseek",
  "fish-audio": "fishaudio",
  google: "google",
  langchain: "langchain",
  liquid: "liquid",
  meta: "meta",
  "meta-llama": "meta",
  microsoft: "microsoft",
  minimax: "minimax",
  mistralai: "mistral",
  moonshotai: "moonshot",
  morph: "morph",
  nvidia: "nvidia",
  openai: "openai",
  perplexity: "perplexity",
  qwen: "qwen",
  recraft: "recraft",
  stepfun: "stepfun",
  "x-ai": "grok",
  "z-ai": "zai",
};

export function hasLogo(model: Model): boolean {
  return model.provider in LOGOS;
}

export function colorVar(color: string): CSSProperties {
  return { "--c": color } as CSSProperties;
}

export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

/** The provider's logo file in /public/logos, if we have one */
export function logoFile(model: Model): string | null {
  const isGemini =
    model.provider === "google" && /gemini|nano banana|veo|lyria/i.test(model.name);
  return isGemini ? "gemini" : (LOGOS[model.provider] ?? null);
}

export function Logo({ model, size }: { model: Model; size?: "small" | "large" }) {
  const file = logoFile(model);
  return (
    <span
      className={`logo ${size ? `logo-${size}` : ""}`}
      style={file ? undefined : { background: categoryStyle(model.category).color }}
      aria-hidden="true"
    >
      {file ? (
        <Image src={`/logos/${file}.svg`} alt="" width={32} height={32} />
      ) : (
        model.shortName.slice(0, 2)
      )}
    </span>
  );
}

export function CategoryChip({ category }: { category: string }) {
  const { label, color, icon } = categoryStyle(category);
  return (
    <span className="chip" style={colorVar(color)}>
      <span className="dot">
        <Icon>{icon}</Icon>
      </span>
      {label}
    </span>
  );
}

export function StatusPill({ model }: { model: Model }) {
  if (model.retired) return <span className="pill pill-up">Retired</span>;
  if (model.endDate) {
    return <span className="pill pill-warn">Ends {formatDate(model.endDate)}</span>;
  }
  if (model.status === "DEPRECATING") return <span className="pill pill-warn">Ending, no date</span>;
  if (model.newThisWeek) return <span className="pill pill-new">New</span>;
  return null;
}

export function ModelTags({ model }: { model: Model }) {
  return (
    <span className="model-tags">
      <CategoryChip category={model.category} /> <StatusPill model={model} />
    </span>
  );
}

export function ChangePill({ pct }: { pct: number }) {
  return (
    <span className={`pill ${pct < 0 ? "pill-down" : "pill-up"}`}>
      {pct < 0 ? "↓" : "↑"} {formatPct(pct)}
    </span>
  );
}

export function LastChange({ model, today }: { model: Model; today: string }) {
  const change = model.lastChange;
  if (!change) return <span className="text-sub">No change</span>;
  if (change.suspicious) return <span className="pill pill-warn">Check price</span>;
  return (
    <>
      <ChangePill pct={change.pct} />
      <small>
        {change.main}, {formatDaysAgo(change.date, today)}
      </small>
    </>
  );
}

export function Price({ model, value }: { model: Model; value: number | null }) {
  if (value && value > 0) return <>{formatUsd(value)}</>;
  if (!model.noPrice) return <span className="text-sub">–</span>;
  return model.freeName ? <>Free</> : <span className="text-sub">Unknown</span>;
}

export function FromTo({ change }: { change: SideChange }) {
  return (
    <>
      {formatUsd(change.from)} to <b>{formatUsd(change.to)}</b>
    </>
  );
}

/** Draws each share as an arc of a ring in a 120 by 120 viewBox. */
export function RingArcs({
  parts,
  width,
}: {
  parts: { share: number; color: string }[];
  width: number;
}) {
  const r = 48;
  const length = 2 * Math.PI * r;
  return parts.map(({ share, color }, i) => {
    const before = parts.slice(0, i).reduce((sum, p) => sum + p.share, 0);
    const dash = share < 1 ? Math.max(0, share * length - 3) : length;
    return (
      <circle
        key={color}
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeDasharray={`${dash} ${length}`}
        strokeDashoffset={-before * length}
        transform="rotate(-90 60 60)"
      />
    );
  });
}

/** Measured width of an element, so charts can draw text at its real size. */
export function useWidth<T extends Element>(): [(node: T | null) => (() => void) | undefined, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: T | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
