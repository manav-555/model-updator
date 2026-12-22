"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PUCHO_TIERS } from "@/lib/categorize";
import {
  deriveModel,
  filterModels,
  sortModels,
  type Filters,
  type Model,
  type ShowFilter,
  type SortKey,
} from "@/lib/model-insights";
import { availableWeeks, bannerWeek, type RecapWeek } from "@/lib/weekly-recap";
import { CATEGORY_NAMES, categoryStyle } from "./categories";
import { ChangesView } from "./ChangesView";
import { CompareDialog } from "./CompareDialog";
import { downloadCsv } from "./export-csv";
import { goToView, LOAD_ATTEMPTS, useModels, useToast, useView, VIEWS } from "./hooks";
import { ModelDetails } from "./ModelDetails";
import { ModelTable, PAGE_SIZE } from "./ModelTable";
import { RecapBanner, RecapDialog } from "./RecapDialog";
import { colorVar, Icon } from "./parts";
import { ThemeButton } from "./ThemeButton";
import { TiersView } from "./TiersView";
import { TopCards } from "./TopCards";

const SHOW_OPTIONS: { value: ShowFilter; label: string }[] = [
  { value: "", label: "All models" },
  { value: "today", label: "Changed today" },
  { value: "new", label: "New this week" },
  { value: "soon", label: "Shutting down in 30 days" },
  { value: "gone", label: "Already retired" },
  { value: "doubt", label: "Prices to double-check" },
];

const NO_FILTERS: Filters = { query: "", category: "", tier: "", show: "" };
const DEFAULT_SORT: { key: SortKey; direction: 1 | -1 } = { key: "recent", direction: 1 };
const MAX_COMPARE = 4;

/** preview: sample data, for the blurred login background */
export function ModelDashboard({ preview = false }: { preview?: boolean }) {
  const { payload, failed, attempt, retry, updateModel } = useModels(preview);
  const view = useView();

  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [recapWeek, setRecapWeek] = useState<RecapWeek | null>(null);
  const [toast, showToast] = useToast();

  const navRef = useRef<HTMLElement>(null);
  const categoriesRef = useRef<HTMLDivElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const scrollTarget = useRef<"categories" | "filters" | null>(null);

  const models = useMemo(
    () => payload?.models.map((row) => deriveModel(row, payload.today)) ?? [],
    [payload]
  );
  const visible = useMemo(
    () =>
      sortModels(
        filterModels(models, filters, CATEGORY_NAMES),
        sort.key,
        sort.direction,
        filters.show
      ),
    [models, filters, sort]
  );
  const recapWeeks = useMemo(
    () => (payload ? availableWeeks(models, payload.today) : []),
    [models, payload]
  );
  const newRecap = payload ? bannerWeek(recapWeeks, payload.today) : null;
  const selected = visible.find((m) => m.slug === selectedSlug) ?? visible[0] ?? null;
  const pickedModels = picked.flatMap((slug) => models.find((m) => m.slug === slug) ?? []);

  // A card can jump to a spot in the model list from any view, once that list is on screen
  useEffect(() => {
    if (view !== "models" || !scrollTarget.current) return;
    const target = scrollTarget.current === "filters" ? filtersRef : categoriesRef;
    scrollTarget.current = null;
    target.current?.scrollIntoView();
  }, [view, filters, selectedSlug]);

  // The pill under the active tab slides because only its position and width change
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const place = () => {
      const tab = nav.querySelector<HTMLElement>("[aria-current]");
      if (!tab) return;
      nav.style.setProperty("--pill-x", `${tab.offsetLeft}px`);
      nav.style.setProperty("--pill-w", `${tab.offsetWidth}px`);
      nav.dataset.pill = "";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [view]);

  const closeDetails = useCallback(() => {
    setDetailsOpen(false);
    openerRef.current?.focus();
    openerRef.current = null;
  }, []);

  useEffect(() => {
    if (!detailsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) closeDetails();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailsOpen, closeDetails]);

  function updateFilters(next: Partial<Filters>) {
    setFilters((prev) => ({ ...prev, ...next }));
    setLimit(PAGE_SIZE);
  }

  function resetTo(next: Partial<Filters>) {
    setFilters({ ...NO_FILTERS, ...next });
    setSort(DEFAULT_SORT);
    setLimit(PAGE_SIZE);
  }

  function openFromTable(slug: string) {
    openerRef.current = document.activeElement as HTMLElement | null;
    setSelectedSlug(slug);
    setDetailsOpen(true);
  }

  /** Opens a model from a card or another view, narrowing the list to it. */
  function revealModel(slug: string) {
    scrollTarget.current = "filters";
    resetTo({ query: slug });
    setSelectedSlug(slug);
    setDetailsOpen(true);
    goToView("models");
  }

  function showGroup(show: ShowFilter) {
    scrollTarget.current = "categories";
    resetTo({ show });
  }

  function changeSort(key: SortKey) {
    setSort((prev) => ({ key, direction: prev.key === key && prev.direction === 1 ? -1 : 1 }));
  }

  function togglePick(slug: string) {
    if (picked.includes(slug)) setPicked(picked.filter((s) => s !== slug));
    else if (picked.length >= MAX_COMPARE) showToast(`You can compare up to ${MAX_COMPARE} models`);
    else setPicked([...picked, slug]);
  }

  async function changeTier(model: Model, puchoTier: string | null) {
    try {
      const res = await fetch(`/api/models/${model.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ puchoTier }),
      });
      if (!res.ok) throw new Error(`Tier update failed: ${res.status}`);
      updateModel(model.id, { puchoTier });
      showToast(puchoTier ? `${model.shortName} moved to ${puchoTier}` : "Tier removed");
    } catch (err) {
      console.error(err);
      showToast("The tier was not saved. Try again.");
    }
  }

  return (
    <>
      <header className="wrap top-bar">
        <span className="brand">ModelPulse</span>
        <nav ref={navRef} className="main-nav" aria-label="Main">
          {VIEWS.map((v) => (
            <a
              key={v.key}
              href={`#${v.key}`}
              aria-current={view === v.key ? "page" : undefined}
              onClick={() => setDetailsOpen(false)}
            >
              {v.label}
            </a>
          ))}
        </nav>
        <div className="top-end">
          {payload?.lastSync && (
            <span className="sync-time">
              <span className="sync-label">Last checked </span>
              {new Date(payload.lastSync.ranAt).toLocaleString("en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
          {recapWeeks.length > 0 && (
            <button type="button" className="btn" onClick={() => setRecapWeek(recapWeeks[0])}>
              Weekly recap
            </button>
          )}
          <ThemeButton />
          <button
            type="button"
            className="btn"
            onClick={() => fetch("/api/logout", { method: "POST" }).then(() => (window.location.href = "/login"))}
          >
            Log out
          </button>
        </div>
      </header>

      {!payload ? (
        <main className="wrap">{failed ? <LoadFailed onRetry={retry} /> : <Loading attempt={attempt} />}</main>
      ) : view === "tiers" ? (
        <TiersView models={models} onOpen={revealModel} />
      ) : view === "changes" ? (
        <ChangesView models={models} today={payload.today} onOpen={revealModel} />
      ) : (
        <main className="wrap">
          {newRecap && (
            <RecapBanner models={models} week={newRecap} onPlay={() => setRecapWeek(newRecap)} />
          )}
          <TopCards
            models={models}
            today={payload.today}
            onOpen={revealModel}
            onShow={showGroup}
            onTiers={() => goToView("tiers")}
          />

          <div ref={categoriesRef} className="categories" role="group" aria-label="Category">
            <CategoryButton
              label="All"
              color="#AEB6D6"
              icon={<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />}
              count={models.length}
              active={!filters.category}
              onClick={() => updateFilters({ category: "" })}
            />
            {[...CATEGORY_NAMES, "other"].map((category) => {
              const inCategory = { ...NO_FILTERS, category };
              const count = filterModels(models, inCategory, CATEGORY_NAMES).length;
              if (category === "other" && count === 0) return null;
              const { label, color, icon } = categoryStyle(category);
              return (
                <CategoryButton
                  key={category}
                  label={category === "other" ? "Other" : label}
                  color={color}
                  icon={icon}
                  count={count}
                  active={filters.category === category}
                  onClick={() => updateFilters({ category })}
                />
              );
            })}
          </div>

          <div ref={filtersRef} className="filters">
            <label className="filter-search">
              Search
              <input
                className="field"
                type="search"
                placeholder="Model or provider"
                autoComplete="off"
                value={filters.query}
                onChange={(e) => updateFilters({ query: e.target.value })}
              />
            </label>
            <label>
              Pucho tier
              <select
                className="field"
                value={filters.tier}
                onChange={(e) => updateFilters({ tier: e.target.value })}
              >
                <option value="">All</option>
                {PUCHO_TIERS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Show
              <select
                className="field"
                value={filters.show}
                onChange={(e) => updateFilters({ show: e.target.value as ShowFilter })}
              >
                {SHOW_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn"
              disabled={visible.length === 0}
              onClick={() => downloadCsv(visible, payload.today)}
            >
              Export CSV
            </button>
          </div>

          <div className="models-layout">
            <ModelTable
              models={visible}
              total={models.length}
              limit={limit}
              today={payload.today}
              filters={filters}
              sort={sort}
              selectedSlug={selected?.slug ?? null}
              picked={picked}
              onSort={changeSort}
              onOpen={openFromTable}
              onPick={togglePick}
              onMore={() => setLimit((n) => n + PAGE_SIZE)}
              onClear={() => resetTo({})}
            />
            {selected && (
              <ModelDetails
                model={selected}
                open={detailsOpen}
                picked={picked.includes(selected.slug)}
                onClose={closeDetails}
                onPick={togglePick}
                onTierChange={changeTier}
              />
            )}
          </div>
        </main>
      )}

      {pickedModels.length > 0 && (
        <div className="tray">
          <span>
            {pickedModels.length === 1
              ? "1 picked, add another"
              : `${pickedModels.length} models picked`}
          </span>
          <button type="button" className="text-btn" onClick={() => setPicked([])}>
            Clear
          </button>
          {pickedModels.length > 1 && (
            <button type="button" className="btn btn-main" onClick={() => setComparing(true)}>
              Compare
            </button>
          )}
        </div>
      )}
      {comparing && payload && (
        <CompareDialog
          models={pickedModels}
          today={payload.today}
          onClose={() => setComparing(false)}
        />
      )}
      {recapWeek && (
        <RecapDialog
          models={models}
          weeks={recapWeeks}
          initialWeek={recapWeek}
          onClose={() => setRecapWeek(null)}
        />
      )}
      <div className="toast" role="status">
        {toast}
      </div>
    </>
  );
}

interface CategoryButtonProps {
  label: string;
  color: string;
  icon: ReactNode;
  count: number;
  active: boolean;
  onClick: () => void;
}

function CategoryButton({ label, color, icon, count, active, onClick }: CategoryButtonProps) {
  return (
    <button type="button" aria-pressed={active} style={colorVar(color)} onClick={onClick}>
      <span className="dot">
        <Icon>{icon}</Icon>
      </span>
      {label} <small>{count}</small>
    </button>
  );
}

/** A shimmering outline of the page, shown while the prices load and while the request is retried. */
function Loading({ attempt }: { attempt: number }) {
  return (
    <div className="loading" role="status">
      <p className="loading-note">
        {attempt > 1
          ? `The database is waking up. Trying again (${attempt} of ${LOAD_ATTEMPTS})…`
          : "Loading prices…"}
      </p>
      <div className="cards" aria-hidden="true">
        {["hero", "today", "new", "tiers", "next"].map((name) => (
          <div key={name} className={`card card-${name} shimmer`} />
        ))}
      </div>
      <div className="categories" aria-hidden="true">
        {[64, 92, 120, 84, 104, 76, 96].map((width, i) => (
          <span key={i} className="skeleton-pill shimmer" style={{ width }} />
        ))}
      </div>
      <div className="skeleton-filters shimmer" aria-hidden="true" />
      <div className="panel skeleton-table" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="skeleton-row">
            <span className="skeleton-logo shimmer" />
            <span className="skeleton-lines">
              <span className="shimmer" style={{ width: `${46 + ((i * 17) % 30)}%` }} />
              <span className="shimmer" style={{ width: `${24 + ((i * 11) % 16)}%` }} />
            </span>
            <span className="skeleton-price shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="panel message">
      <h2>Prices could not be loaded</h2>
      <p>The database may be waking up. Wait a few seconds, then try again.</p>
      <button type="button" className="btn btn-main" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
