import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { utcToday, type ModelRow } from "@/lib/model-insights";
import { sampleModels } from "@/lib/sample-models";

const REFRESH_MS = 5 * 60 * 1000;
export const LOAD_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;

interface Payload {
  models: ModelRow[];
  lastSync: { ranAt: string } | null;
  /** Set when the data arrives, so every label agrees on what "today" is */
  today: string;
}

/** The database sleeps when idle, and the request that wakes it can fail, so try a few times. */
async function fetchModels(onAttempt: (attempt: number) => void): Promise<Omit<Payload, "today">> {
  for (let attempt = 1; ; attempt++) {
    onAttempt(attempt);
    const res = await fetch("/api/models", { cache: "no-store" });
    if (res.ok) return res.json();
    if (attempt >= LOAD_ATTEMPTS) throw new Error(`Models request failed: ${res.status}`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
}

/** Loads every model once, then again when the tab regains focus and every five minutes. */
export function useModels(preview = false) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [failed, setFailed] = useState(false);
  /** Which try the current request is on, so the loading screen can say the database is waking up */
  const [attempt, setAttempt] = useState(1);

  const load = useCallback(async () => {
    if (preview) {
      setPayload({ models: sampleModels(), lastSync: { ranAt: new Date().toISOString() }, today: utcToday() });
      return;
    }
    try {
      const json = await fetchModels(setAttempt);
      setPayload({ models: json.models, lastSync: json.lastSync, today: utcToday() });
      setFailed(false);
    } catch (err) {
      // With data already on screen, keep showing it and try again at the next refresh
      console.error(err);
      setFailed(true);
    }
  }, [preview]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") load();
    };
    const first = setTimeout(load, 0);
    const interval = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  const retry = useCallback(() => {
    setFailed(false);
    load();
  }, [load]);

  const updateModel = useCallback((id: string, change: Partial<ModelRow>) => {
    setPayload(
      (prev) =>
        prev && {
          ...prev,
          models: prev.models.map((m) => (m.id === id ? { ...m, ...change } : m)),
        }
    );
  }, []);

  return { payload, failed, attempt, retry, updateModel };
}

export const VIEWS = [
  { key: "models", label: "Models" },
  { key: "tiers", label: "Pucho tiers" },
  { key: "changes", label: "Changes" },
] as const;

export type View = (typeof VIEWS)[number]["key"];

function readView(): View {
  const hash = window.location.hash.slice(1);
  return VIEWS.find((v) => v.key === hash)?.key ?? "models";
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function goToView(view: View) {
  window.location.hash = view;
}

/** The current view lives in the address, so links and the back button work. */
export function useView(): View {
  const view = useSyncExternalStore<View>(subscribeToHash, readView, () => "models");
  const previous = useRef(view);
  useEffect(() => {
    if (previous.current === view) return;
    previous.current = view;
    window.scrollTo(0, 0);
  }, [view]);
  return view;
}

export function useToast(): [string, (message: string) => void] {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(""), 3500);
  }, []);
  return [message, show];
}
