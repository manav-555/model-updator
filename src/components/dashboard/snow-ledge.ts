/**
 * Snow lying on the price card. Press on it and drag to roll a ball. Let go gently and the ball
 * stays; bring two together and they become a snowman. Let go mid-swing to throw and break one.
 */
const STEP = 6;
const DEPTH = 13;
const GRAVITY = 1400;
const REBUILD_MS = 8000;
/** Pointer speed (px/s) above which a ball is thrown, or hits hard enough to break a snowman */
const HARD = 700;
const BIG_ENOUGH = 9;
const MOST = 6;
/** Not the copy behind the login form: that one is only a blurred, inert backdrop */
const CARD = ".card-hero:not([inert] *)";

type Flying = { x: number; y: number; vx: number; vy: number; r: number };
/** x of a resting ball or a snowman is measured from the card's left edge, so it follows the card */
type Ball = { x: number; r: number; area: number };
type Snowman = { x: number; low: number; high: number };

export function runSnowLedge(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d")!;
  const snow: number[] = [];
  let pointer: { x: number; y: number; vx: number; vy: number; t: number } | null = null;
  let held: Ball | null = null;
  let resting: Ball[] = [];
  let men: Snowman[] = [];
  let thrown: Flying[] = [];
  let bits: Flying[] = [];
  let fallenAt = -REBUILD_MS;
  let brushedX: number | null = null;
  let dragging = false;
  let last = performance.now();
  let frame = 0;

  const move = (e: PointerEvent) => {
    const t = performance.now();
    const dt = Math.max(16, t - (pointer?.t ?? t)) / 1000;
    pointer = {
      x: e.clientX,
      y: e.clientY,
      vx: pointer ? (e.clientX - pointer.x) / dt : 0,
      vy: pointer ? (e.clientY - pointer.y) / dt : 0,
      t,
    };
  };
  const zone = () => {
    const card = document.querySelector(CARD)?.getBoundingClientRect();
    return card && { card, at: pointer!.x - card.left, above: pointer!.y - card.top };
  };
  /** The snow strip, or a ball resting on it */
  const grabbable = () => {
    const z = zone();
    return !!z && z.at > 0 && z.at < z.card.width && z.above < 14 &&
      (z.above > -20 || resting.some((b) => Math.hypot(b.x - z.at, z.above + b.r) < b.r + 6));
  };
  const cursor = () => {
    const kind = dragging ? "grabbing" : pointer && grabbable() ? "grab" : "";
    if (kind) document.documentElement.dataset.snowCursor = kind;
    else delete document.documentElement.dataset.snowCursor;
  };
  const down = (e: PointerEvent) => {
    pointer = null;
    move(e);
    if (e.button !== 0 || !grabbable()) return;
    // Stops text selection, and the card underneath from opening
    e.preventDefault();
    dragging = true;
    cursor();
  };
  const up = (e: PointerEvent) => {
    if (!dragging) return;
    move(e);
    dragging = false;
    cursor();
    // The click that follows this release must not open the card
    const swallow = (click: Event) => {
      click.preventDefault();
      click.stopPropagation();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
  };
  // A finger that is dragging snow must not scroll the page
  const still = (e: TouchEvent) => dragging && e.preventDefault();
  const hover = (e: PointerEvent) => {
    move(e);
    cursor();
  };
  window.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", hover);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  window.addEventListener("touchmove", still, { passive: false });

  const circle = (x: number, y: number, r: number, color = "#fff") => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const burst = (x: number, y: number, count: number) => {
    for (let i = 0; i < count; i++) {
      bits.push({ x, y, vx: (Math.random() - 0.5) * 420, vy: -Math.random() * 380, r: 2 + Math.random() * 4 });
    }
  };
  const fly = (b: Flying, dt: number) => {
    b.vy += GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    circle(b.x, b.y, b.r);
    return b.y < innerHeight + 30;
  };

  const snowman = (x: number, ground: number, low: number, high: number, s: number) => {
    const head = ground - (low * 1.7 + high * 0.7) * s;
    circle(x, ground - low * 0.85 * s, low * s);
    circle(x, head, high * s);
    circle(x - high * 0.3 * s, head - high * 0.2 * s, 1.6 * s, "#14162B");
    circle(x + high * 0.4 * s, head - high * 0.2 * s, 1.6 * s, "#14162B");
    ctx.fillStyle = "#FF7468";
    ctx.fillRect(x - high * s, head + high * 0.7 * s, high * 2 * s, high * 0.5 * s);
    ctx.beginPath();
    ctx.moveTo(x, head);
    ctx.lineTo(x - high * 1.1 * s, head + high * 0.3 * s);
    ctx.lineTo(x, head + high * 0.4 * s);
    ctx.fill();
  };
  const ball = (x: number, y: number, r: number) => {
    circle(x, y, r, "#eef3ff");
    // Two stripes that turn as it moves, so it reads as rolling
    ctx.strokeStyle = "#b9c8f0";
    ctx.lineWidth = 2;
    for (const offset of [0, 2.2]) {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.6, x / r + offset, x / r + offset + 1.2);
      ctx.stroke();
    }
  };

  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;

    const scale = devicePixelRatio || 1;
    if (canvas.width !== Math.round(innerWidth * scale) || canvas.height !== Math.round(innerHeight * scale)) {
      canvas.width = Math.round(innerWidth * scale);
      canvas.height = Math.round(innerHeight * scale);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);

    // The card only exists on the Models view
    const card = document.querySelector(CARD)?.getBoundingClientRect();
    if (!card) {
      held = null;
      return;
    }
    const left = card.left + 14;
    const top = card.top;
    const count = Math.floor((card.width - 28) / STEP);
    while (snow.length < count) snow.push(DEPTH * (0.6 + 0.4 * Math.abs(Math.sin(snow.length / 3))));
    snow.length = count;

    const grown = Math.min(1, Math.max(0, (now - fallenAt - REBUILD_MS / 2) / (REBUILD_MS / 2)));
    // The first snowman comes back after a while; the ones you build stay until broken
    const home = { x: card.width - 40, low: 14, high: 10 };

    // Dragging along the ledge rolls snow into the ball; lifted off it, the ball is just carried
    const brushing = dragging && pointer && Math.abs(pointer.y - (top - 8)) < 28;
    // A pointer that has stopped moving has no speed, whatever its last event said
    const speed = pointer && now - pointer.t < 120 ? Math.hypot(pointer.vx, pointer.vy) : 0;
    if (dragging && pointer) {
      const at = pointer.x - card.left;
      if (!held) {
        // Pick a resting ball back up
        const i = resting.findIndex((b) => Math.hypot(b.x - at, pointer!.y - (top - b.r)) < b.r + 8);
        if (i >= 0) held = resting.splice(i, 1)[0];
      }
      if (held) held = { ...held, x: at };
    }
    if (brushing && pointer) {
      const at = pointer.x - card.left;
      const reach = Math.max(12, held?.r ?? 0);
      // Everything passed since the last frame, so a fast sweep leaves no stripes
      const from = Math.min(pointer.x, brushedX ?? pointer.x) - reach;
      const to = Math.max(pointer.x, brushedX ?? pointer.x) + reach;
      brushedX = pointer.x;
      let gathered = 0;
      for (let i = 0; i < count; i++) {
        const x = left + i * STEP;
        if (x >= from && x <= to) {
          gathered += snow[i] * STEP;
          snow[i] = 0;
        }
      }
      const area = (held?.area ?? 0) + gathered;
      if (area > 40) held = { area, r: Math.min(20, 4 + Math.sqrt(area / Math.PI) / 1.5), x: at };
    } else brushedX = null;

    // Where the ball is drawn: on the ledge while rolling, under the pointer once lifted
    const lift = held && pointer && !brushing ? Math.min(top - held.r, pointer.y) : top - (held?.r ?? 0);

    if (held && !dragging) {
      const offEnd = held.x < 0 || held.x > card.width || (pointer?.y ?? 0) > top + 30;
      const clamp = (v: number) => Math.max(-900, Math.min(900, v));
      if (offEnd || speed > HARD) {
        thrown.push({ x: card.left + held.x, y: Math.min(pointer?.y ?? top, top - held.r), r: held.r, vx: clamp(pointer?.vx ?? 0), vy: clamp(pointer?.vy ?? 0) });
      } else resting = [...resting, held].slice(-MOST);
      held = null;
    }

    // Two big enough balls that touch become a snowman
    if (held && held.r >= BIG_ENOUGH) {
      const a: Ball = held;
      const i = resting.findIndex((b) => b.r >= BIG_ENOUGH && Math.abs(b.x - a.x) < a.r + b.r - 4);
      if (i >= 0) {
        const b = resting.splice(i, 1)[0];
        men = [...men, { x: b.x, low: Math.max(a.r, b.r), high: Math.min(a.r, b.r) * 0.8 }].slice(-MOST);
        held = null;
      }
    }

    // Piles back up, a little at a time
    for (let i = 0; i < count; i++) snow[i] = Math.min(DEPTH, snow[i] + dt * 0.9);

    ctx.fillStyle = "#fff";
    for (let i = 0; i < count; i++) {
      if (snow[i] < 0.5) continue;
      ctx.beginPath();
      ctx.ellipse(left + i * STEP, top + 3 - snow[i] / 2, STEP, snow[i] / 2 + 1, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (grown > 0) snowman(card.left + home.x, top, home.low, home.high, grown);
    for (const man of men) snowman(card.left + man.x, top, man.low, man.high, 1);
    for (const b of resting) ball(card.left + b.x, top - b.r, b.r);
    if (held) ball(card.left + held.x, lift, held.r);

    /** Breaks whatever snowman the ball touches, and says whether there was one */
    const smash = (x: number, y: number, r: number) => {
      const touches = (man: Snowman) =>
        Math.abs(x - card.left - man.x) < r + man.low + 2 && y > top - (man.low + man.high) * 1.8 - r && y < top + r;
      const hit = men.find(touches) ?? (grown === 1 && touches(home) ? home : undefined);
      if (!hit) return false;
      if (hit === home) fallenAt = now;
      else men = men.filter((man) => man !== hit);
      burst(x, y, 14);
      burst(card.left + hit.x, top - hit.low * 1.6, 22);
      return true;
    };

    if (held && speed > HARD && smash(card.left + held.x, lift, held.r)) held = null;
    thrown = thrown.filter((b) => {
      const alive = fly(b, dt);
      return b.r > 7 && smash(b.x, b.y, b.r) ? false : alive;
    });
    bits = bits.filter((b) => fly(b, dt));
  };

  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointerdown", down);
    window.removeEventListener("pointermove", hover);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    window.removeEventListener("touchmove", still);
    delete document.documentElement.dataset.snowCursor;
  };
}
