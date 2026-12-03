"use client";

import { useEffect, useRef } from "react";
import {
  AreaSeries,
  ColorType,
  createChart,
  type IChartApi,
  type Time,
} from "lightweight-charts";

export interface ChartPoint {
  date: string;
  input: number;
  output: number;
  cacheRead: number | null;
}

interface PriceChartProps {
  data: ChartPoint[];
  metric: "input" | "output" | "cache";
}

export function PriceChart({ data, metric }: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: "#0b0f17" },
        textColor: "#8b949e",
        fontFamily: "var(--font-geist-mono), monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(30, 41, 59, 0.45)" },
        horzLines: { color: "rgba(30, 41, 59, 0.45)" },
      },
      rightPriceScale: {
        borderColor: "#1e293b",
      },
      timeScale: {
        borderColor: "#1e293b",
        timeVisible: false,
      },
      crosshair: {
        vertLine: { color: "#475569", labelBackgroundColor: "#1e293b" },
        horzLine: { color: "#475569", labelBackgroundColor: "#1e293b" },
      },
      width: container.clientWidth,
      height: 240,
    });

    chartRef.current = chart;

    const colorMap = {
      input: {
        line: "#10b981",
        top: "rgba(16, 185, 129, 0.32)",
        bottom: "rgba(16, 185, 129, 0.02)",
      },
      output: {
        line: "#38bdf8",
        top: "rgba(56, 189, 248, 0.30)",
        bottom: "rgba(56, 189, 248, 0.02)",
      },
      cache: {
        line: "#f59e0b",
        top: "rgba(245, 158, 11, 0.30)",
        bottom: "rgba(245, 158, 11, 0.02)",
      },
    }[metric];

    const series = chart.addSeries(AreaSeries, {
      lineColor: colorMap.line,
      topColor: colorMap.top,
      bottomColor: colorMap.bottom,
      lineWidth: 2,
      priceFormat: {
        type: "price",
        precision: 4,
        minMove: 0.0001,
      },
    });

    const uniqueByDate = new Map<string, number>();
    for (const point of data) {
      const val =
        metric === "input"
          ? point.input
          : metric === "output"
          ? point.output
          : point.cacheRead ?? 0;
      uniqueByDate.set(point.date, val);
    }

    const seriesData = Array.from(uniqueByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({
        time: date as Time,
        value,
      }));

    if (seriesData.length > 0) {
      series.setData(seriesData);
      chart.timeScale().fitContent();
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
        }
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [data, metric]);

  if (data.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-lg border border-slate-800/80 bg-[#0b0f17] text-xs text-slate-500">
        No price snapshots recorded yet. Run a sync to start tracking history.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-lg border border-slate-800/80 bg-[#0b0f17]"
    />
  );
}
