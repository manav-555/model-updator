import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { runSnowLedge } from "./snow-ledge";

/** 1 December to 7 January, by the viewer's clock. */
function inSeason(): boolean {
  const now = new Date();
  return now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 7);
}

function savedOn(): boolean {
  try {
    return localStorage.getItem("snow") !== "off";
  } catch {
    return true;
  }
}

const never = () => () => {};

/** Winter decoration and its off switch. Drifts and snowman: snow-ledge.ts and [data-snow] in CSS. */
export function SnowButton() {
  // The server does not know the viewer's date, so it renders nothing
  const season = useSyncExternalStore(never, inSeason, () => false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const on = season && (choice ?? savedOn());
  const ledge = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!on || !ledge.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return runSnowLedge(ledge.current);
  }, [on]);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-snow", on);
    return () => document.documentElement.removeAttribute("data-snow");
  }, [on]);

  if (!season) return null;

  const toggle = () => {
    setChoice(!on);
    try {
      localStorage.setItem("snow", on ? "off" : "on");
    } catch {
      // Storage can be blocked; the choice then lasts until the page is closed
    }
  };

  return (
    <>
      <button type="button" className="btn snow-btn" aria-label="Snow" aria-pressed={on} onClick={toggle}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" />
        </svg>
      </button>
      {on && <canvas ref={ledge} className="snow-ledge" aria-hidden="true" />}
      {on && (
        <div className="snow" aria-hidden="true">
          {Array.from({ length: 45 }, (_, i) => (
            <i
              key={i}
              style={{
                left: `${(i * 37) % 100}%`,
                width: 3 + (i % 4),
                height: 3 + (i % 4),
                animationDuration: `${9 + (i % 7) * 2}s`,
                animationDelay: `-${(i * 13) % 20}s`,
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
