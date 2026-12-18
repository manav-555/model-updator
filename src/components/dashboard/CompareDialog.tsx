import { useEffect, useRef, type ReactNode } from "react";
import { formatContext, unitLabel, type Model } from "@/lib/model-insights";
import { categoryStyle } from "./categories";
import { CategoryChip, colorVar, LastChange, Logo, Price, StatusPill } from "./parts";

interface CompareDialogProps {
  models: Model[];
  today: string;
  onClose: () => void;
}

export function CompareDialog({ models, today, onClose }: CompareDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const unitsDiffer =
    new Set(models.map(unitLabel)).size > 1 || models.some((m) => m.unitUnsure);

  const priceCell = (m: Model, key: "latestInput" | "latestOutput") => {
    const max = Math.max(...models.map((other) => other[key]));
    return (
      <>
        <span className="compare-price">
          <Price model={m} value={m[key]} />
        </span>
        {m[key] > 0 && !unitsDiffer && (
          <div
            className="compare-bar"
            style={{
              ...colorVar(categoryStyle(m.category).color),
              width: `${(m[key] / max) * 100}%`,
            }}
          />
        )}
      </>
    );
  };

  const rows: [string, (m: Model) => ReactNode][] = [
    ["Input", (m) => priceCell(m, "latestInput")],
    ["Output", (m) => priceCell(m, "latestOutput")],
    ["Unit", (m) => unitLabel(m) || "Not known"],
    ["Last change", (m) => <LastChange model={m} today={today} />],
    ["Context", (m) => formatContext(m.contextLength)],
    ["Category", (m) => <CategoryChip category={m.category} />],
    ["Pucho tier", (m) => m.puchoTier ?? "Not assigned"],
    [
      "Status",
      (m) => (m.retired || m.ending || m.newThisWeek ? <StatusPill model={m} /> : "Active"),
    ],
  ];

  return (
    <dialog ref={ref} className="compare" aria-labelledby="compare-title" onClose={onClose}>
      <div className="compare-head">
        <h2 id="compare-title">Compare models</h2>
        <button type="button" className="btn" onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>
      <div className="compare-scroll">
        {unitsDiffer && (
          <div className="note">
            These models use different or unconfirmed units, so their prices do not compare
            directly.
          </div>
        )}
        <table className="data-table">
          <thead>
            <tr>
              <td />
              {models.map((m) => (
                <th key={m.id} scope="col">
                  <Logo model={m} size="large" />
                  {m.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, cell]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {models.map((m) => (
                  <td key={m.id}>{cell(m)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </dialog>
  );
}
