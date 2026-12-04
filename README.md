# ModelPulse Terminal (`model-updator`)

Real-time AI model market terminal that tracks token/media pricing, detects newly launched models across modalities, records historical price snapshots, and posts automated update summaries directly to ClickUp.

---

## Features

- **Financial-Terminal Screener UI:** Filter by 9 model categories (`Chat`, `Tool Calling`, `Image`, `Vision/OCR`, `TTS`, `STT`, `Video`, `Code`, `Office`), 4 Pucho tiers (`Pucho Lite`, `Pucho Pro`, `Pucho Max`, `Pucho Office`), 7-day new arrivals, 24h price drops, and instant search.
- **Historical Charts & Sparklines:** Daily input, output, and cache-read price history powered by `lightweight-charts` across `7d`, `1m`, `3m`, `1y`, and `all` ranges, plus 1-click filtered CSV export.
- **Multi-Source Ingestion:**
  - **OpenRouter:** Live `/api/v1/models` JSON feed + `?order=newest` multi-modality catalog + model SSR / `llms.txt` fallback for per-image, per-second, per-minute, and per-character models.
  - **OpenAI Direct:** Parses official `developers.openai.com/api/docs/pricing.md` tables.
  - **Google AI Studio Direct:** Scrapes `aistudio.google.com/docs/pricing` via headless Playwright Chromium.
- **Dual-Cadence Cloud Automation (GitHub Actions):**
  - **Every 20 minutes (`models-only`):** Lightweight check that ingests newly released models within minutes of launch.
  - **Every 12 hours (`full`):** Full pricing sync across OpenRouter, OpenAI, and Google AI Studio with daily snapshot upserts.
- **Deprecation & Shutdown Radar:** Tracks official sunset schedules across OpenRouter (`expiration_date`), OpenAI (`deprecations.md`), Anthropic (`model-deprecations.md`), and Google Gemini (`deprecations.md.txt`). Flags retiring models up to 90 days ahead (`DEPRECATING` / `RETIRED`) with countdown badges, replacement recommendations, source links, and tiered ClickUp alerts (initial, 30d, 7d, 1d/retired).
- **Idempotent ClickUp Task Comments:** Groups newly detected `DEPRECATION`, `NEW_MODEL`, `PRICE_DROP`, and `PRICE_HIKE` events into a single formatted ClickUp task comment and marks each event (`notifiedClickup = true`) only after ClickUp confirms delivery.

---

## Architecture

```mermaid
flowchart LR
  subgraph Sources["Upstream Sources"]
    OR["OpenRouter API + Catalog"]
    OA["OpenAI pricing.md"]
    GA["Google AI Studio (Playwright)"]
  end

  subgraph Automation["GitHub Actions (model-sync.yml)"]
    M20["Every 20m: models-only"]
    H12["Every 12h: full sync"]
  end

  DB[("Neon PostgreSQL (Prisma)")]
  CU["ClickUp Task Comments (API v2)"]
  UI["Next.js 16 Dashboard (Vercel)"]

  M20 --> OR
  H12 --> OR & OA & GA
  OR & OA & GA --> DB
  Automation --> CU
  DB <--> UI
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 16.5 (App Router, Turbopack, Cache Components), React 19, TypeScript |
| **Styling & Charts** | Tailwind CSS v4, Lucide Icons, TradingView `lightweight-charts` |
| **Database & ORM** | Neon Serverless PostgreSQL, Prisma 6 |
| **Ingestion & Parsing** | Fetch + Zod, Cheerio, Playwright (Chromium) |
| **Automation & Alerts** | GitHub Actions Cron, Vercel Cron (daily fallback), ClickUp API v2 |

---

## Project Structure

```text
model-updator/
├── .github/workflows/
│   └── model-sync.yml              # 20m new-model watcher + 12h full pricing workflow
├── prisma/
│   └── schema.prisma               # Model, PriceSnapshot, MarketEvent, SyncLog
├── scripts/
│   ├── run-sync.ts                 # CLI sync runner (--mode=full|models-only, --skip-clickup)
│   └── daily-sync.ps1              # Optional local PowerShell trigger for /api/sync
├── src/
│   ├── app/
│   │   ├── api/models/route.ts     # Screener list, KPIs, recent events, last sync
│   │   ├── api/models/[id]/route.ts# Model historical snapshots & tier/category PATCH
│   │   ├── api/sync/route.ts       # Protected manual/cron sync endpoint
│   │   ├── api/export/route.ts     # Filtered CSV export
│   │   └── page.tsx                # Main terminal page
│   ├── components/
│   │   ├── TerminalDashboard.tsx   # Screener table, filters, KPIs, ticker, detail drawer
│   │   ├── PriceChart.tsx          # Interactive historical price chart
│   │   └── Sparkline.tsx           # Inline 30-day trend sparkline
│   ├── lib/
│   │   ├── notifications/clickup.ts# Grouped ClickUp task commenter
│   │   ├── sync/auto-scheduler.ts  # Sync orchestrator & local background scheduler
│   │   ├── sync/openrouter.ts      # OpenRouter API + newest catalog sync
│   │   ├── sync/direct-providers.ts# OpenAI markdown + Google AI Studio scraper
│   │   ├── categorize.ts           # Category & provider classification rules
│   │   ├── sheet-watchlist.ts      # Curated baseline model & Pucho tier watchlist
│   │   └── prisma.ts               # Singleton Prisma client
│   └── instrumentation.ts          # Starts local scheduler on non-serverless Node runs
└── vercel.json                     # Daily Vercel Cron backup (/api/sync)
```

---

## Local Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your credentials:

```env
DATABASE_URL="postgresql://neondb_owner:YOUR_PASSWORD@ep-example-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require"
CLICKUP_API_TOKEN="pk_YOUR_CLICKUP_TOKEN"
CLICKUP_TASK_ID="YOUR_CLICKUP_TASK_ID"
CRON_SECRET="your-random-secret-hex"
```

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (Neon recommended) |
| `CLICKUP_API_TOKEN` | Optional | Personal ClickUp API token (`Settings → Apps → API Token`) |
| `CLICKUP_TASK_ID` | Optional | Target ClickUp task ID from `https://app.clickup.com/t/<TASK_ID>` |
| `CRON_SECRET` | Production | Bearer secret protecting external `GET`/`POST` calls to `/api/sync` |

### 3. Push Database Schema & Seed Initial Data

```bash
npm run db:push
npm run sync:full
```

*(To seed without posting initial events to ClickUp, run `npx tsx scripts/run-sync.ts --mode=full --skip-clickup`.)*

### 4. Start the Dev Server

```bash
npm run dev
```

Open `http://localhost:3000`.

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Generate Prisma client and build for production |
| `npm run start` | Run production Next.js server |
| `npm run db:push` | Sync `prisma/schema.prisma` tables to PostgreSQL |
| `npm run sync:models` | Fast check for newly released models + ClickUp comment |
| `npm run sync:full` | Full pricing sync (OpenRouter + OpenAI + Google) + ClickUp comment |
| `npm run lint` | Run ESLint |

---

## API Routes

| Method & Path | Description |
| :--- | :--- |
| `GET /api/models` | Returns tracked models, 30-day sparklines, KPI summary, market events, and last sync status. Query params: `category`, `tier`, `search`, `onlyNew`, `onlyDrops`, `onlyDeprecating`. |
| `GET /api/models/[id]` | Returns historical snapshots (`range=7d\|1m\|3m\|1y\|all`) and event log for a model. |
| `PATCH /api/models/[id]` | Updates a model's `puchoTier` or `category`. |
| `GET \| POST /api/sync` | Triggers a sync (`?mode=full\|models-only`) and flushes pending ClickUp notifications. Requires `Authorization: Bearer <CRON_SECRET>` or a same-origin browser `POST`. |
| `GET /api/export` | Downloads a CSV snapshot (`?category=...&tier=...`). |

---

## Production Deployment

1. **GitHub Actions (`Settings → Secrets and variables → Actions`):**
   Add repository secrets `DATABASE_URL`, `CLICKUP_API_TOKEN`, and `CLICKUP_TASK_ID`. The workflow in `.github/workflows/model-sync.yml` runs `models-only` every 20 minutes and `full` at `00:00` and `12:00` UTC (and supports manual `workflow_dispatch` runs).
2. **Vercel:**
   Import the GitHub repository on Vercel and set `DATABASE_URL`, `CLICKUP_API_TOKEN`, `CLICKUP_TASK_ID`, and `CRON_SECRET` under **Environment Variables**, then deploy.
