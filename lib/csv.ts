/**
 * CSV export helpers. A spreadsheet treats a cell that starts with = + - @ (or a tab/CR) as a
 * formula, so a merchant called "=HYPERLINK(...)" could run when the file is opened. Those cells
 * are prefixed with an apostrophe so they stay plain text.
 */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: Array<Array<unknown>>): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
