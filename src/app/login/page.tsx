"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ModelDashboard } from "@/components/dashboard/ModelDashboard";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
      });
      if (res.ok) {
        setOpen(true); // CSS clears the blur; skipped under reduced motion
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        setTimeout(() => router.replace("/"), reduce ? 0 : 700);
        return;
      }
      setError((await res.json().catch(() => null))?.error ?? "Login failed");
    } catch {
      setError("Could not reach the server");
    }
    setBusy(false);
  }

  return (
    <div className="login" data-open={open}>
      <div className="login-bg" aria-hidden="true" inert>
        <ModelDashboard preview />
      </div>
      <div className="login-blur" />
      <main className="login-card">
        <span className="brand">ModelPulse</span>
        <h1>Sign in</h1>
        <form onSubmit={submit}>
          <label>Username<input name="username" autoComplete="username" required autoFocus /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <p className="login-error" role="alert">{error}</p>
          <button className="btn btn-main" disabled={busy}>{busy ? "Checking…" : "Log in"}</button>
        </form>
      </main>
    </div>
  );
}
