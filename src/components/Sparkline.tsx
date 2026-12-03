"use client";

interface SparklineProps {
  values: number[];
  changePct: number;
}

export function Sparkline({ values, changePct }: SparklineProps) {
  const data = values.length >= 2 ? values : [values[0] ?? 0, values[0] ?? 0];
  const width = 68;
  const height = 22;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data
    .map((val, idx) => {
      const x = (idx / Math.max(data.length - 1, 1)) * (width - 4) + 2;
      const y = height - 3 - ((val - min) / range) * (height - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const stroke =
    changePct < 0 ? "#10b981" : changePct > 0 ? "#f43f5e" : "#64748b";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}
