import { useState } from "react";

export function LogoutButton({ onError }: { onError: (message: string) => void }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function logout() {
    setState("busy");
    try {
      const res = await fetch("/api/logout", { method: "POST" });
      if (!res.ok) throw new Error(`Logout failed: ${res.status}`);
      // Fade the page out first; with reduced motion there is nothing to wait for
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        document.documentElement.dataset.leaving = "";
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      window.location.href = "/login";
    } catch (err) {
      console.error(err);
      setState("failed");
      onError("Could not log out. Try again.");
    }
  }

  return (
    <button
      type="button"
      className="btn logout-btn"
      data-state={state}
      disabled={state === "busy"}
      aria-busy={state === "busy"}
      onClick={logout}
      // The shake is the failure cue; once it ends the button is back to normal
      onAnimationEnd={() => setState((s) => (s === "failed" ? "idle" : s))}
    >
      {state === "busy" ? (
        <svg className="logout-spin" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3a9 9 0 1 0 9 9" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4" />
          <g className="logout-arrow">
            <path d="M16 8l4 4-4 4M20 12H10" />
          </g>
        </svg>
      )}
      {state === "busy" ? "Logging out…" : "Log out"}
    </button>
  );
}
