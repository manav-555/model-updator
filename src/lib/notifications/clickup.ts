import { prisma } from "@/lib/prisma";

export interface ClickUpNotifyResult {
  sent: boolean;
  eventsCount: number;
  commentId?: string;
  skippedReason?: string;
  error?: string;
}

function formatUsd(val: number): string {
  if (val === 0) return "$0.00";
  if (val < 0.01) return `$${val.toFixed(4)}`;
  if (val < 0.1) return `$${val.toFixed(3)}`;
  return `$${val.toFixed(2)}`;
}

/**
 * Finds all MarketEvents not yet posted to ClickUp (`notifiedClickup: false`),
 * posts a single grouped comment to the configured ClickUp task, and marks
 * those exact events as notified once ClickUp acknowledges receipt.
 */
export async function notifyPendingClickUpEvents(): Promise<ClickUpNotifyResult> {
  const token = process.env.CLICKUP_API_TOKEN?.trim();
  const taskId = process.env.CLICKUP_TASK_ID?.trim();

  if (!token || !taskId) {
    return {
      sent: false,
      eventsCount: 0,
      skippedReason: "CLICKUP_API_TOKEN or CLICKUP_TASK_ID not configured",
    };
  }

  const pendingEvents = await prisma.marketEvent.findMany({
    where: { notifiedClickup: false },
    orderBy: { createdAt: "asc" },
    include: {
      model: {
        select: {
          name: true,
          slug: true,
          provider: true,
          category: true,
          puchoTier: true,
          pricingUnit: true,
          latestInput: true,
          latestOutput: true,
        },
      },
    },
  });

  if (pendingEvents.length === 0) {
    return {
      sent: false,
      eventsCount: 0,
      skippedReason: "No new model or price updates to report",
    };
  }

  const deprecations = pendingEvents.filter((e) => e.type === "DEPRECATION");
  const newModels = pendingEvents.filter((e) => e.type === "NEW_MODEL");
  const priceDrops = pendingEvents.filter((e) => e.type === "PRICE_DROP");
  const priceHikes = pendingEvents.filter((e) => e.type === "PRICE_HIKE");
  const otherEvents = pendingEvents.filter(
    (e) =>
      e.type !== "DEPRECATION" &&
      e.type !== "NEW_MODEL" &&
      e.type !== "PRICE_DROP" &&
      e.type !== "PRICE_HIKE"
  );

  const timestampUtc = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const sections: string[] = [`🤖 ModelPulse Auto-Update (${timestampUtc})`];

  if (deprecations.length > 0) {
    const lines = deprecations.map((e) => {
      const tierTag = e.model.puchoTier ? `[${e.model.puchoTier}] ` : "";
      return `• ${tierTag}${e.summary}`;
    });
    sections.push(`⚠️ DEPRECATION WARNINGS (${deprecations.length})\n${lines.join("\n")}`);
  }

  if (newModels.length > 0) {
    const lines = newModels.map((e) => {
      const m = e.model;
      const inPrice = formatUsd(Number(m.latestInput));
      const outPrice = formatUsd(Number(m.latestOutput));
      return `• ${m.name} [${m.slug}] — ${m.category} | In: ${inPrice} / Out: ${outPrice} (${m.pricingUnit})`;
    });
    sections.push(`🆕 NEW MODELS (${newModels.length})\n${lines.join("\n")}`);
  }

  if (priceDrops.length > 0) {
    const lines = priceDrops.map((e) => `• ${e.summary}`);
    sections.push(`📉 PRICE DROPS (${priceDrops.length})\n${lines.join("\n")}`);
  }

  if (priceHikes.length > 0) {
    const lines = priceHikes.map((e) => `• ${e.summary}`);
    sections.push(`📈 PRICE INCREASES (${priceHikes.length})\n${lines.join("\n")}`);
  }

  if (otherEvents.length > 0) {
    const lines = otherEvents.map((e) => `• ${e.summary}`);
    sections.push(`🔔 OTHER UPDATES (${otherEvents.length})\n${lines.join("\n")}`);
  }

  const commentText = sections.join("\n\n");

  try {
    const response = await fetch(
      `https://api.clickup.com/api/v2/task/${encodeURIComponent(taskId)}/comment`,
      {
        method: "POST",
        headers: {
          Authorization: token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          comment_text: commentText,
          notify_all: true,
        }),
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      return {
        sent: false,
        eventsCount: pendingEvents.length,
        error: `ClickUp API HTTP ${response.status}: ${errBody.slice(0, 200)}`,
      };
    }

    const payload = (await response.json().catch(() => ({}))) as { id?: string | number };

    await prisma.marketEvent.updateMany({
      where: {
        id: { in: pendingEvents.map((e) => e.id) },
      },
      data: {
        notifiedClickup: true,
      },
    });

    return {
      sent: true,
      eventsCount: pendingEvents.length,
      commentId: payload.id !== undefined ? String(payload.id) : undefined,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown ClickUp API error";
    return {
      sent: false,
      eventsCount: pendingEvents.length,
      error: message,
    };
  }
}
