import { utcToday, dayNumber, type ModelRow } from "./model-insights";

const DAY_MS = 86_400_000;
const daysAgo = (today: string, n: number) => new Date((dayNumber(today) - n) * DAY_MS).toISOString().slice(0, 10);

// [name, provider, category, tier, input, output, status, days until sunset, new, input price before the last day]
const ROWS: [string, string, string, string | null, number, number, string, number | null, boolean, number][] = [
  ["Nova Pro 2", "Acme AI", "Chat", "Pucho Pro", 0.6, 2.4, "ACTIVE", null, false, 0.5],
  ["Nova Lite 2", "Acme AI", "Chat", "Pucho Lite", 0.1, 0.4, "ACTIVE", null, true, 0.1],
  ["Orbit Max", "Orbitly", "Chat", "Pucho Max", 3, 15, "ACTIVE", null, false, 3.2],
  ["Orbit Tools", "Orbitly", "Tool Calling", "Pucho Pro", 0.8, 3.2, "ACTIVE", null, false, 0.8],
  ["Lumen Vision", "Lumen", "Vision/OCR", null, 1.2, 4.8, "ACTIVE", null, true, 1.2],
  ["Pixel Forge", "Forge Labs", "Image", null, 2, 2, "ACTIVE", null, false, 2],
  ["Echo Speak", "Echo", "Text to Speech", null, 4, 4, "ACTIVE", null, true, 4],
  ["Echo Listen", "Echo", "Speech to Text", null, 0.5, 0.5, "ACTIVE", null, false, 0.5],
  ["Coder One", "Syntax Inc", "Code", "Pucho Pro", 1, 4, "ACTIVE", null, false, 1.25],
  ["Docu Reader", "Pagewise", "Office", "Pucho Office", 0.3, 1.2, "ACTIVE", null, false, 0.3],
  ["Nova Classic", "Acme AI", "Chat", null, 0.5, 1.5, "DEPRECATING", 7, false, 0.5],
  ["Orbit Legacy", "Orbitly", "Chat", null, 2, 8, "DEPRECATING", 21, false, 2],
  ["Clip Motion", "Forge Labs", "Video", null, 5, 5, "ACTIVE", null, true, 5],
  ["Nova Flash", "Acme AI", "Chat", "Pucho Lite", 0.05, 0.2, "ACTIVE", null, false, 0.05],
];

/** Made-up models for the blurred login background: the real data stays behind the login. */
export function sampleModels(): ModelRow[] {
  const today = utcToday();
  return ROWS.map(([name, provider, category, puchoTier, input, output, status, sunsetDays, isNew, before], i) => {
    // Flat on the last two days, so only the rows with a different `before` count as changed today
    const wobble = (d: number) => (d >= 28 ? 1 : 1 + Math.sin(i + d / 3) * 0.04);
    const sparkline = Array.from({ length: 30 }, (_, d) => {
      const last = d === 29;
      const base = last ? input : before * wobble(d);
      return { date: daysAgo(today, 29 - d), input: base, output: last ? output : output * wobble(d), cache: null };
    });
    return {
      id: `sample-${i}`,
      slug: name.toLowerCase().replace(/ /g, "-"),
      name,
      provider,
      category,
      puchoTier,
      source: "SAMPLE",
      pricingUnit: "PER_1M_TOKENS",
      contextLength: 128000,
      modality: null,
      latestInput: input,
      latestOutput: output,
      latestCacheRead: null,
      status,
      sunsetAt: sunsetDays === null ? null : new Date(Date.parse(today) + sunsetDays * DAY_MS).toISOString(),
      replacementModel: null,
      deprecationSource: null,
      isNew,
      firstSeenAt: new Date(Date.parse(today) - (isNew ? 2 : 90) * DAY_MS).toISOString(),
      sparkline,
    };
  });
}
