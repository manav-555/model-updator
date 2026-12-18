export function csvEscape(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return "";
  let str = String(val);

  // Guard against spreadsheet formula injection (CWE-1236) while keeping numeric negatives intact
  if (typeof val === "string" && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((row) => row.map(csvEscape).join(",")).join("\n");
}
