"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Download,
  ExternalLink,
  Search,
  Sparkles,
  TrendingDown,
  Zap,
} from "lucide-react";
import { MODEL_CATEGORIES, PUCHO_TIERS } from "@/lib/categorize";
import { PriceChart, type ChartPoint } from "./PriceChart";
import { Sparkline } from "./Sparkline";

interface ModelRow {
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
  latestCacheWrite: number | null;
  change24hPct: number;
  status: string;
  sunsetAt: string | null;
  replacementModel: string | null;
  deprecationSource: string | null;
  isNew: boolean;
  firstSeenAt: string;
  lastUpdatedAt: string;
  sparkline: { date: string; input: number; output: number; cache: number | null }[];
}

interface MarketEventItem {
  id: string;
  modelId?: string;
  type: string;
  summary: string;
  pctChange: number | null;
  createdAt: string;
  modelSlug: string;
  modelName: string;
}

interface DashboardPayload {
  models: ModelRow[];
  kpis: {
    totalModels: number;
    newCount: number;
    dropsCount: number;
    deprecatingCount: number;
    avgInput: number;
  };
  events: MarketEventItem[];
  lastSync: {
    status: string;
    modelsProcessed: number;
    newModelsCount: number;
    priceChangesCount: number;
    ranAt: string;
  } | null;
}

interface ModelDetailPayload {
  id: string;
  slug: string;
  name: string;
  provider: string;
  category: string;
  puchoTier: string | null;
  source: string;
  contextLength: number | null;
  modality: string | null;
  latestInput: number;
  latestOutput: number;
  latestCacheRead: number | null;
  latestCacheWrite: number | null;
  change24hPct: number;
  status: string;
  sunsetAt: string | null;
  replacementModel: string | null;
  deprecationSource: string | null;
  isNew: boolean;
  snapshots: ChartPoint[];
  events: {
    id: string;
    type: string;
    summary: string;
    createdAt: string;
  }[];
}

function formatPrice(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  if (val === 0) return "$0.00";
  if (val < 0.01) return `$${val.toFixed(4)}`;
  if (val < 0.1) return `$${val.toFixed(3)}`;
  return `$${val.toFixed(2)}`;
}

function getDaysUntilSunset(sunsetAt: string | null | undefined): number | null {
  if (!sunsetAt) return null;
  const ms = new Date(sunsetAt).getTime() - Date.now();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

export function TerminalDashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [category, setCategory] = useState<string>("All");
  const [tier, setTier] = useState<string>("All");
  const [onlyNew, setOnlyNew] = useState(false);
  const [onlyDrops, setOnlyDrops] = useState(false);
  const [onlyDeprecating, setOnlyDeprecating] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"default" | "name" | "input" | "output" | "change" | "sunset">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const screenerRef = useRef<HTMLDivElement | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ModelDetailPayload | null>(null);
  const [range, setRange] = useState<"7d" | "1m" | "3m" | "1y" | "all">("1m");
  const [metric, setMetric] = useState<"input" | "output" | "cache">("input");

  const loadModels = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (category !== "All") params.set("category", category);
      if (tier !== "All") params.set("tier", tier);
      if (onlyNew) params.set("onlyNew", "true");
      if (onlyDrops) params.set("onlyDrops", "true");
      if (onlyDeprecating) params.set("onlyDeprecating", "true");
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/models?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load models");
      const json: DashboardPayload = await res.json();
      setData(json);

      if (json.models.length > 0) {
        setSelectedId((prev) =>
          prev && json.models.some((m) => m.id === prev) ? prev : json.models[0].id
        );
      } else {
        setSelectedId(null);
        setDetail(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [category, tier, onlyNew, onlyDrops, onlyDeprecating, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadModels();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadModels]);

  // Keep data fresh: refetch when the tab regains focus and every 5 minutes while visible
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        loadModels();
      }
    };
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);
    const interval = setInterval(refreshIfVisible, 5 * 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
      clearInterval(interval);
    };
  }, [loadModels]);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    let cancelled = false;
    fetch(`/api/models/${selectedId}?range=${range}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json) setDetail(json);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedId, range]);

  async function handleTierChange(modelId: string, newTier: string) {
    const value = newTier === "NONE" ? null : newTier;
    await fetch(`/api/models/${modelId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ puchoTier: value }),
    });
    setDetail((prev) => (prev && prev.id === modelId ? { ...prev, puchoTier: value } : prev));
    loadModels();
  }

  const sortedModels = useMemo(() => {
    if (!data?.models) return [];
    const list = [...data.models];
    list.sort((a, b) => {
      if (sortBy === "default") {
        if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
        if (a.isNew && b.isNew) {
          return new Date(b.firstSeenAt).getTime() - new Date(a.firstSeenAt).getTime();
        }
        return a.name.localeCompare(b.name);
      }

      let cmp = 0;
      if (sortBy === "name") cmp = a.name.localeCompare(b.name);
      if (sortBy === "input") cmp = a.latestInput - b.latestInput;
      if (sortBy === "output") cmp = a.latestOutput - b.latestOutput;
      if (sortBy === "change") cmp = a.change24hPct - b.change24hPct;
      if (sortBy === "sunset") {
        const aTime = a.sunsetAt ? new Date(a.sunsetAt).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.sunsetAt ? new Date(b.sunsetAt).getTime() : Number.MAX_SAFE_INTEGER;
        cmp = aTime - bTime;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [data, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedModels.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = sortedModels.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const pageEnd = Math.min(currentPage * pageSize, sortedModels.length);
  const paginatedModels = useMemo(
    () => sortedModels.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sortedModels, currentPage, pageSize]
  );

  function toggleSort(col: "name" | "input" | "output" | "change") {
    setPage(1);
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  }

  const tickerItems = useMemo(() => {
    if (!data) return [];
    if (data.events.length > 0) return data.events.slice(0, 15);
    return data.models.slice(0, 12).map((m) => ({
      id: m.id,
      modelId: m.id,
      type: m.isNew ? "NEW_MODEL" : "PRICE",
      summary: `${m.slug}  ${formatPrice(m.latestInput)} / ${formatPrice(m.latestOutput)}`,
      pctChange: m.change24hPct,
      createdAt: m.lastUpdatedAt,
      modelSlug: m.slug,
      modelName: m.name,
    }));
  }, [data]);

  const exportUrl = `/api/export?category=${encodeURIComponent(category)}&tier=${encodeURIComponent(tier)}${onlyDeprecating ? "&onlyDeprecating=true" : ""}`;

  return (
    <div className="flex min-h-screen flex-col bg-[#07090d] text-slate-100">
      {/* TOP LIVE TICKER BAR */}
      <div className="flex items-center justify-between border-b border-slate-800/90 bg-[#0b0f17] px-4 py-2 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-400 border border-emerald-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE MARKET
          </span>
          <div className="relative flex-1 overflow-hidden">
            {tickerItems.length > 0 ? (
              <div className="animate-ticker gap-8 font-mono text-[11px]">
                {[...tickerItems, ...tickerItems].map((ev, idx) => (
                  <button
                    type="button"
                    key={`${ev.id}-${idx}`}
                    onClick={() => {
                      if (ev.modelId) {
                        setCategory("All");
                        setOnlyNew(false);
                        setOnlyDrops(false);
                        setOnlyDeprecating(false);
                        setSelectedId(ev.modelId);
                        screenerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap hover:text-white"
                  >
                    <span className="text-slate-400 hover:text-slate-200">{ev.modelSlug}</span>
                    {ev.type === "NEW_MODEL" ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        NEW
                      </span>
                    ) : ev.type === "DEPRECATION" ? (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                        {ev.pctChange !== null && ev.pctChange <= 0
                          ? "RETIRED"
                          : ev.pctChange !== null
                          ? `⚠ ${Math.round(ev.pctChange)}d`
                          : "DEPREC"}
                      </span>
                    ) : ev.pctChange !== null && ev.pctChange < 0 ? (
                      <span className="text-emerald-400">▼ {Math.abs(ev.pctChange).toFixed(1)}%</span>
                    ) : ev.pctChange !== null && ev.pctChange > 0 ? (
                      <span className="text-rose-400">▲ +{ev.pctChange.toFixed(1)}%</span>
                    ) : (
                      <span className="text-slate-500">0.0%</span>
                    )}
                    <span className="text-slate-700">|</span>
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-slate-500 font-mono">
                Automated sync runs every 20m (new models) &amp; 12h (pricing)
              </span>
            )}
          </div>
        </div>

        <div className="ml-4 flex shrink-0 items-center gap-3">
          {data?.lastSync && (
            <span className="font-mono text-[11px] text-slate-400">
              Last Sync: {new Date(data.lastSync.ranAt).toLocaleString()}
            </span>
          )}
        </div>
      </div>

      {/* MAIN CONTAINER */}
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 p-4 lg:p-6">
        {/* HEADER */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-white">
              <Activity className="h-5 w-5 text-emerald-400" />
              ModelPulse Terminal
            </h1>
            <p className="text-xs text-slate-400">
              Automated daily AI model rate card (Input · Output · Cache per 1M tokens) &amp; new listing radar
            </p>
          </div>
        </div>

        {/* KPI STRIP */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => {
              setCategory("All");
              setTier("All");
              setOnlyNew(false);
              setOnlyDrops(false);
              setOnlyDeprecating(false);
              setSortBy("default");
              setSortDir("asc");
              setPage(1);
              screenerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className={`cursor-pointer rounded-xl border p-4 text-left transition ${
              !onlyNew && !onlyDrops && !onlyDeprecating && category === "All"
                ? "border-slate-600 bg-[#111826]"
                : "border-slate-800/80 bg-[#0d121b] hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Tracked Models</span>
              <Activity className="h-4 w-4 text-slate-500" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
              {data?.kpis.totalModels ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Click to view all tracked models</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCategory("All");
              setOnlyDrops(false);
              setOnlyDeprecating(false);
              setOnlyNew(true);
              setSortBy("default");
              setPage(1);
              screenerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className={`cursor-pointer rounded-xl border p-4 text-left transition ${
              onlyNew
                ? "border-amber-400/70 bg-amber-500/10"
                : "border-slate-800/80 bg-[#0d121b] hover:border-amber-500/40"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>New Arrivals (7D)</span>
              <Sparkles className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-300">
              {data?.kpis.newCount ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Click to inspect newly arrived models →</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCategory("All");
              setOnlyNew(false);
              setOnlyDeprecating(false);
              setOnlyDrops(true);
              setSortBy("change");
              setSortDir("asc");
              setPage(1);
              screenerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className={`cursor-pointer rounded-xl border p-4 text-left transition ${
              onlyDrops
                ? "border-emerald-400/70 bg-emerald-500/10"
                : "border-slate-800/80 bg-[#0d121b] hover:border-emerald-500/40"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Price Drops (24H)</span>
              <TrendingDown className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-400">
              {data?.kpis.dropsCount ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Click to view affected cheaper models →</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCategory("All");
              setOnlyNew(false);
              setOnlyDrops(false);
              setOnlyDeprecating(true);
              setSortBy("sunset");
              setSortDir("asc");
              setPage(1);
              screenerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className={`cursor-pointer rounded-xl border p-4 text-left transition ${
              onlyDeprecating
                ? "border-rose-400/70 bg-rose-500/10"
                : "border-slate-800/80 bg-[#0d121b] hover:border-rose-500/40"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Deprecating (90D)</span>
              <AlertTriangle className="h-4 w-4 text-rose-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-rose-400">
              {data?.kpis.deprecatingCount ?? 0}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Models retiring soon or shut down →</div>
          </button>

          <div className="col-span-2 rounded-xl border border-slate-800/80 bg-[#0d121b] p-4 lg:col-span-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Avg Input Index</span>
              <Zap className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
              ${(data?.kpis.avgInput ?? 0).toFixed(2)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Per 1M input tokens</div>
          </div>
        </div>

        {/* FILTER & CATEGORY BAR */}
        <div ref={screenerRef} className="flex flex-col gap-3 rounded-xl border border-slate-800/80 bg-[#0d121b] p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {["All", ...MODEL_CATEGORIES].map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  setCategory(cat);
                  setOnlyNew(false);
                  setOnlyDrops(false);
                  setOnlyDeprecating(false);
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  category === cat && !onlyNew && !onlyDrops && !onlyDeprecating
                    ? "bg-slate-100 text-slate-950"
                    : "bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                }`}
              >
                {cat}
              </button>
            ))}
            <button
              onClick={() => {
                setOnlyDrops(false);
                setOnlyDeprecating(false);
                setOnlyNew((v) => !v);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                onlyNew
                  ? "bg-amber-400 text-slate-950"
                  : "border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              New Arrivals
            </button>
            <button
              onClick={() => {
                setOnlyNew(false);
                setOnlyDeprecating(false);
                setOnlyDrops((v) => !v);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                onlyDrops
                  ? "bg-emerald-400 text-slate-950"
                  : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              }`}
            >
              <TrendingDown className="h-3 w-3" />
              Price Drops
            </button>
            <button
              onClick={() => {
                setOnlyNew(false);
                setOnlyDrops(false);
                setPage(1);
                setOnlyDeprecating((v) => {
                  const next = !v;
                  if (next) {
                    setSortBy("sunset");
                    setSortDir("asc");
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                onlyDeprecating
                  ? "bg-rose-400 text-slate-950"
                  : "border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              Deprecating Soon
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Pucho Tier:
              </span>
              {["All", ...PUCHO_TIERS].map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setTier(t);
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs transition ${
                    tier === t
                      ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                      : "bg-slate-900/70 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search model or provider..."
                  className="w-56 rounded-md border border-slate-800 bg-[#07090d] py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-slate-600 focus:outline-none"
                />
              </div>
              <a
                href={exportUrl}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            </div>
          </div>
        </div>

        {/* SPLIT-SCREEN WORKSPACE: SCREENER TABLE + CHART TERMINAL */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* LEFT: SCREENER TABLE (8 cols) */}
          <div className="xl:col-span-8 overflow-hidden rounded-xl border border-slate-800/80 bg-[#0d121b]">
            <div className="max-h-[680px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-800 bg-[#0b0f17] font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th
                      onClick={() => toggleSort("name")}
                      className="cursor-pointer px-3 py-3 hover:text-white"
                    >
                      Model / Ticker {sortBy === "name" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </th>
                    <th className="px-2 py-3">Category</th>
                    <th className="px-2 py-3">Tier</th>
                    <th
                      onClick={() => toggleSort("input")}
                      className="cursor-pointer px-2 py-3 text-right hover:text-white"
                    >
                      Input/1M {sortBy === "input" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </th>
                    <th
                      onClick={() => toggleSort("output")}
                      className="cursor-pointer px-2 py-3 text-right hover:text-white"
                    >
                      Output/1M {sortBy === "output" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </th>
                    <th className="px-2 py-3 text-right">Cache/1M</th>
                    <th
                      onClick={() => toggleSort("change")}
                      className="cursor-pointer px-2 py-3 text-right hover:text-white"
                    >
                      24h % {sortBy === "change" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </th>
                    <th className="px-3 py-3 text-right">Trend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                        Loading market data...
                      </td>
                    </tr>
                  ) : sortedModels.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                        No models match the current filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedModels.map((m) => {
                      const isSelected = m.id === selectedId;
                      const daysLeft = getDaysUntilSunset(m.sunsetAt);
                      const isRetired =
                        m.status === "RETIRED" || m.status === "DEPRECATED" || (daysLeft !== null && daysLeft <= 0);
                      const isDeprecating = !isRetired && m.status === "DEPRECATING";
                      const isUrgent = isDeprecating && daysLeft !== null && daysLeft <= 14;

                      return (
                        <tr
                          key={m.id}
                          onClick={() => setSelectedId(m.id)}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? "bg-slate-800/70"
                              : "hover:bg-slate-900/70"
                          }`}
                        >
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-medium ${
                                  isRetired ? "line-through text-slate-400" : "text-slate-100"
                                }`}
                              >
                                {m.name}
                              </span>
                              {isRetired && (
                                <span
                                  title={
                                    m.sunsetAt
                                      ? `Retired on ${m.sunsetAt.slice(0, 10)}`
                                      : "Retired"
                                  }
                                  className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300 border border-rose-500/40"
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  RETIRED
                                </span>
                              )}
                              {isDeprecating && (
                                <span
                                  title={
                                    m.sunsetAt
                                      ? `Shutdown scheduled for ${m.sunsetAt.slice(0, 10)}`
                                      : "Deprecation announced"
                                  }
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold border ${
                                    isUrgent
                                      ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                                      : "bg-orange-500/15 text-orange-300 border-orange-500/30"
                                  }`}
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  {daysLeft !== null
                                    ? `Deprecating in ${daysLeft}d`
                                    : "Deprecating"}
                                </span>
                              )}
                              {m.status === "NOT_SAFE" && (
                                <span className="rounded bg-orange-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-orange-300 border border-orange-500/30">
                                  NOT SAFE
                                </span>
                              )}
                              {m.isNew && (
                                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300 border border-amber-500/30">
                                  NEW
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500">
                              <span>{m.slug}</span>
                              {(isRetired || isDeprecating) && m.replacementModel && (
                                <span className="text-amber-300/90">
                                  → {m.replacementModel}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2.5">
                            <span className="rounded bg-slate-800/90 px-2 py-0.5 text-[11px] text-slate-300">
                              {m.category}
                            </span>
                          </td>
                          <td className="px-2 py-2.5">
                            {m.puchoTier ? (
                              <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300 border border-sky-500/30">
                                {m.puchoTier.replace("Pucho ", "")}
                              </span>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-200">
                            {formatPrice(m.latestInput)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-200">
                            {formatPrice(m.latestOutput)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-400">
                            {formatPrice(m.latestCacheRead)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                            {m.change24hPct < 0 ? (
                              <span className="inline-flex items-center gap-0.5 text-emerald-400">
                                <ArrowDownRight className="h-3 w-3" />
                                {Math.abs(m.change24hPct).toFixed(1)}%
                              </span>
                            ) : m.change24hPct > 0 ? (
                              <span className="inline-flex items-center gap-0.5 text-rose-400">
                                <ArrowUpRight className="h-3 w-3" />+{m.change24hPct.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="text-slate-500">0.0%</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-block">
                              <Sparkline
                                values={m.sparkline.map((s) => s.input)}
                                changePct={m.change24hPct}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* PAGINATION BAR */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-[#0b0f17] px-3 py-2.5 text-xs">
              <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
                <span>
                  Showing <strong className="text-slate-200">{pageStart}–{pageEnd}</strong> of{" "}
                  <strong className="text-slate-200">{sortedModels.length}</strong>
                </span>
                <label className="inline-flex items-center gap-1.5">
                  <span className="text-slate-500">Rows:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200 focus:outline-none"
                  >
                    {[10, 20, 50, 100].map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-1 font-mono text-[11px]">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="px-2 text-slate-400">
                  Page <strong className="text-slate-200">{currentPage}</strong> / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: MODEL CHART TERMINAL (4 cols) */}
          <div className="xl:col-span-4 flex flex-col gap-4 rounded-xl border border-slate-800/80 bg-[#0d121b] p-4">
            {detail ? (
              <>
                <div className="flex items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-base font-bold text-white">{detail.name}</h2>
                      {detail.isNew && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                          NEW
                        </span>
                      )}
                    </div>
                    <p className="truncate font-mono text-[11px] text-slate-400">{detail.slug}</p>
                  </div>
                  <span className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    {detail.source}
                  </span>
                </div>

                {/* DEPRECATION / RETIREMENT ALERT BANNER */}
                {(detail.status === "DEPRECATING" ||
                  detail.status === "RETIRED" ||
                  detail.sunsetAt) && (() => {
                  const dLeft = getDaysUntilSunset(detail.sunsetAt);
                  const retired =
                    detail.status === "RETIRED" || (dLeft !== null && dLeft <= 0);
                  const urgent = !retired && dLeft !== null && dLeft <= 14;
                  const sunsetStr = detail.sunsetAt ? detail.sunsetAt.slice(0, 10) : "TBA";

                  return (
                    <div
                      className={`rounded-lg border p-3 text-xs ${
                        retired || urgent
                          ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                          : "border-orange-500/40 bg-orange-500/10 text-orange-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          {retired
                            ? `Retired (${sunsetStr})`
                            : dLeft !== null
                            ? `Deprecating in ${dLeft} day${dLeft === 1 ? "" : "s"} (${sunsetStr})`
                            : "Deprecation Announced (Date TBA)"}
                        </span>
                        {detail.deprecationSource &&
                          detail.deprecationSource.startsWith("https://") && (
                            <a
                              href={detail.deprecationSource}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded bg-slate-950/60 px-2 py-0.5 font-mono text-[10px] text-slate-200 hover:bg-slate-950"
                            >
                              Source
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                      </div>
                      {detail.replacementModel && (
                        <div className="mt-1.5 text-[11px] text-slate-200/90">
                          Recommended replacement:{" "}
                          <code className="rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-amber-300">
                            {detail.replacementModel}
                          </code>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* CURRENT QUOTE CARDS */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-slate-800 bg-[#07090d] p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Input / 1M</div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-400">
                      {formatPrice(detail.latestInput)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#07090d] p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Output / 1M</div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-sky-400">
                      {formatPrice(detail.latestOutput)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#07090d] p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Cache / 1M</div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-400">
                      {formatPrice(detail.latestCacheRead)}
                    </div>
                  </div>
                </div>

                {/* CHART CONTROLS: RANGE + METRIC */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#07090d] p-0.5">
                    {(["7d", "1m", "3m", "1y", "all"] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => setRange(r)}
                        className={`rounded px-2 py-1 font-mono text-[11px] uppercase transition ${
                          range === r
                            ? "bg-slate-800 text-white"
                            : "text-slate-500 hover:text-slate-300"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#07090d] p-0.5">
                    {(["input", "output", "cache"] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => setMetric(m)}
                        className={`rounded px-2 py-1 text-[11px] capitalize transition ${
                          metric === m
                            ? "bg-slate-800 text-white"
                            : "text-slate-500 hover:text-slate-300"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* TRADINGVIEW CHART */}
                <PriceChart data={detail.snapshots} metric={metric} />

                {/* TIER ASSIGNMENT + METADATA */}
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800/80 bg-[#07090d] p-3 text-xs">
                  <div>
                    <label className="block text-[10px] uppercase text-slate-500">
                      Assign Pucho Tier
                    </label>
                    <select
                      value={detail.puchoTier ?? "NONE"}
                      onChange={(e) => handleTierChange(detail.id, e.target.value)}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:outline-none"
                    >
                      <option value="NONE">Unassigned</option>
                      {PUCHO_TIERS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase text-slate-500">Context / Modality</div>
                    <div className="mt-1.5 break-words font-mono text-xs leading-relaxed text-slate-300">
                      {detail.contextLength
                        ? `${(detail.contextLength / 1000).toFixed(0)}K ctx`
                        : "—"}{" "}
                      ·{" "}
                      {(detail.modality ?? detail.category)
                        .replace(/->/g, " → ")
                        .replace(/\+/g, " + ")}
                    </div>
                  </div>
                </div>

                {/* EVENT LOG */}
                <div>
                  <h3 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                    Price &amp; Listing Events
                  </h3>
                  <div className="max-h-40 space-y-1.5 overflow-auto pr-1">
                    {detail.events.length === 0 ? (
                      <div className="text-xs text-slate-500">No events logged yet.</div>
                    ) : (
                      detail.events.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-start justify-between gap-2 rounded border border-slate-800/70 bg-[#07090d] px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="text-slate-300">{ev.summary}</span>
                          <span className="shrink-0 font-mono text-[10px] text-slate-500">
                            {new Date(ev.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-full min-h-[360px] flex-col items-center justify-center text-center text-xs text-slate-500">
                <Activity className="mb-2 h-8 w-8 text-slate-700" />
                Select any model from the screener to inspect its price chart and event history.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
