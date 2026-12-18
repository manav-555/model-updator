import { buildClickUpComment } from "@/lib/notifications/clickup-format";
import { prisma } from "@/lib/prisma";

export interface ClickUpNotifyResult {
  sent: boolean;
  eventsCount: number;
  commentId?: string;
  skippedReason?: string;
  error?: string;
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
          category: true,
          puchoTier: true,
          pricingUnit: true,
          latestInput: true,
          latestOutput: true,
          sunsetAt: true,
          replacementModel: true,
          deprecationSource: true,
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

  const commentMarkdown = buildClickUpComment(pendingEvents);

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
          comment_markdown: commentMarkdown,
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
