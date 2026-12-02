/**
 * Tiny dependency-free PDF writer (text and filled rectangles, Helvetica). It exists so monthly
 * reports cost nothing to produce and need no extra package. Text is limited to Latin-1;
 * other characters are shown as "?".
 */
import { formatMoney } from "@/lib/money";
import type { CurrencyReport, MonthReport } from "@/lib/backup/report";
import { MONTH_NAMES, parsePeriod } from "@/lib/backup/report";

// Helvetica glyph widths for ASCII 32..126, in 1/1000 em.
const W = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

function clean(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const c = ch.codePointAt(0) ?? 63;
    out += c >= 32 && c <= 126 ? ch : c >= 160 && c <= 255 ? ch : c === 9 || c === 10 || c === 13 ? " " : "?";
  }
  return out;
}

export function textWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of clean(text)) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c <= 126 ? W[c - 32] : 556;
  }
  return (w / 1000) * size * (bold ? 1.07 : 1);
}

export function fit(text: string, size: number, maxWidth: number, bold = false): string {
  const t = clean(text);
  if (textWidth(t, size, bold) <= maxWidth) return t;
  let s = t;
  while (s.length > 1 && textWidth(`${s}...`, size, bold) > maxWidth) s = s.slice(0, -1);
  return `${s}...`;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const n = (v: number) => (Math.round(v * 100) / 100).toString();

type Rgb = [number, number, number];

export class PdfBuilder {
  readonly width = 595;
  readonly height = 842;
  private pages: string[][] = [[]];

  private get ops() {
    return this.pages[this.pages.length - 1];
  }
  addPage() {
    this.pages.push([]);
  }
  get pageCount() {
    return this.pages.length;
  }

  text(x: number, y: number, str: string, o: { size?: number; bold?: boolean; color?: Rgb; align?: "left" | "right" } = {}) {
    const size = o.size ?? 10;
    const t = clean(str);
    const [r, g, b] = o.color ?? [0.1, 0.1, 0.12];
    const px = o.align === "right" ? x - textWidth(t, size, o.bold) : x;
    this.ops.push(`BT /${o.bold ? "F2" : "F1"} ${n(size)} Tf ${n(r)} ${n(g)} ${n(b)} rg ${n(px)} ${n(y)} Td (${esc(t)}) Tj ET`);
  }

  rect(x: number, y: number, w: number, h: number, color: Rgb) {
    if (w <= 0 || h <= 0) return;
    this.ops.push(`${n(color[0])} ${n(color[1])} ${n(color[2])} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f`);
  }

  build(title: string): Uint8Array {
    const objs: string[] = [];
    const pageIds: number[] = [];
    // 1 catalog, 2 pages, 3/4 fonts, 5 info; then per page: content, page
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objs[5] = `<< /Title (${esc(clean(title))}) /Producer (Aturan) >>`;
    let id = 6;
    for (const ops of this.pages) {
      const stream = ops.join("\n");
      const contentId = id++;
      const pageId = id++;
      objs[contentId] = `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`;
      objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
      pageIds.push(pageId);
    }
    objs[2] = `<< /Type /Pages /Kids [${pageIds.map((p) => `${p} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    let out = "%PDF-1.4\n";
    const offsets: number[] = [];
    for (let i = 1; i < objs.length; i++) {
      offsets[i] = Buffer.byteLength(out, "latin1");
      out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
    }
    const xref = Buffer.byteLength(out, "latin1");
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Uint8Array(Buffer.from(out, "latin1"));
  }
}

const INK: Rgb = [0.1, 0.1, 0.12];
const MUTED: Rgb = [0.4, 0.42, 0.46];
const ACCENT: Rgb = [0.09, 0.45, 0.35];
const BAR: Rgb = [0.55, 0.78, 0.7];
const RED: Rgb = [0.75, 0.2, 0.2];
const MARGIN = 44;

export function buildReportPdf(report: MonthReport): Uint8Array {
  const pdf = new PdfBuilder();
  let y = pdf.height - 56;
  const right = pdf.width - MARGIN;
  const contentW = right - MARGIN;

  const need = (h: number) => {
    if (y - h < 50) {
      pdf.addPage();
      y = pdf.height - 56;
    }
  };
  const heading = (text: string) => {
    need(40);
    y -= 8;
    pdf.text(MARGIN, y, text, { size: 12.5, bold: true, color: ACCENT });
    y -= 16;
  };

  pdf.text(MARGIN, y, "Aturan", { size: 11, bold: true, color: ACCENT });
  pdf.text(right, y, "Your Money. Your Rules.", { size: 9, color: MUTED, align: "right" });
  y -= 28;
  pdf.text(MARGIN, y, `Monthly report - ${report.label}`, { size: 20, bold: true });
  y -= 18;
  pdf.text(MARGIN, y, `${report.expenseCount} transaction${report.expenseCount === 1 ? "" : "s"}  |  Time zone: ${report.timezone}  |  Generated ${report.generatedAt.slice(0, 10)}`, { size: 9, color: MUTED });
  y -= 10;

  if (report.currencies.length === 0) {
    y -= 24;
    pdf.text(MARGIN, y, "No spending was recorded this month.", { size: 11, color: MUTED });
  }

  const sliceTable = (rows: CurrencyReport["byCategory"], cur: string) => {
    const max = Math.max(1, ...rows.map((r) => r.cents));
    for (const r of rows) {
      need(16);
      pdf.text(MARGIN, y, fit(r.label, 9.5, 150), { size: 9.5 });
      pdf.rect(MARGIN + 160, y - 1, (contentW - 300) * (r.cents / max), 8, BAR);
      pdf.text(right - 52, y, formatMoney(r.cents, cur), { size: 9.5, align: "right" });
      pdf.text(right, y, `${Math.round(r.share * 100)}%`, { size: 9.5, color: MUTED, align: "right" });
      y -= 14;
    }
  };

  for (const c of report.currencies) {
    if (report.currencies.length > 1 || c.count === 0) {
      need(40);
      y -= 14;
      pdf.text(MARGIN, y, `Currency: ${c.currency}`, { size: 14, bold: true });
      y -= 8;
    }
    heading("Summary");
    const stat = (label: string, value: string, x: number, yy: number) => {
      pdf.text(x, yy, label, { size: 8.5, color: MUTED });
      pdf.text(x, yy - 14, value, { size: 13, bold: true });
    };
    need(60);
    stat("Total spend", formatMoney(c.totalCents, c.currency), MARGIN, y);
    stat("Transactions", String(c.count), MARGIN + 170, y);
    stat("Average", formatMoney(c.averageCents, c.currency), MARGIN + 290, y);
    y -= 40;
    if (c.receivedCents > 0 || c.toppedUpCents > 0) {
      need(46);
      stat("Money received", formatMoney(c.receivedCents, c.currency), MARGIN, y);
      stat("Wallet top-ups (not spending)", formatMoney(c.toppedUpCents, c.currency), MARGIN + 170, y);
      stat("Received minus spent", formatMoney(c.receivedCents - c.totalCents, c.currency), MARGIN + 380, y);
      y -= 40;
    }
    if (c.highest && c.lowest) {
      need(30);
      pdf.text(MARGIN, y, `Highest: ${formatMoney(c.highest.cents, c.currency)} at ${fit(c.highest.merchant, 9.5, 180)} (${c.highest.date.slice(0, 10)})`, { size: 9.5 });
      y -= 14;
      pdf.text(MARGIN, y, `Lowest: ${formatMoney(c.lowest.cents, c.currency)} at ${fit(c.lowest.merchant, 9.5, 180)} (${c.lowest.date.slice(0, 10)})`, { size: 9.5 });
      y -= 14;
    }

    if (c.count > 0) {
      heading("By category");
      sliceTable(c.byCategory, c.currency);
      heading("By payment method");
      sliceTable(c.byMethod, c.currency);
      heading("Top merchants");
      sliceTable(c.topMerchants, c.currency);

      heading("Daily spending");
      need(80);
      const maxDay = Math.max(1, ...c.daily.map((d) => d.cents));
      const bw = contentW / c.daily.length;
      const base = y - 58;
      c.daily.forEach((d, i) => pdf.rect(MARGIN + i * bw + 0.6, base, Math.max(0.5, bw - 1.2), Math.max(d.cents ? 1 : 0, (d.cents / maxDay) * 54), BAR));
      pdf.text(MARGIN, base - 11, "1", { size: 8, color: MUTED });
      pdf.text(right, base - 11, String(c.daily.length), { size: 8, color: MUTED, align: "right" });
      pdf.text(MARGIN + contentW / 2, base - 11, `Busiest day: ${formatMoney(maxDay, c.currency)}`, { size: 8, color: MUTED });
      y = base - 22;
    }

    if (c.budgets.length > 0) {
      heading("Budgets");
      for (const b of c.budgets) {
        need(16);
        pdf.text(MARGIN, y, fit(b.category, 9.5, 120), { size: 9.5 });
        pdf.text(MARGIN + 130, y, `${formatMoney(b.spentCents, c.currency)} of ${formatMoney(b.budgetCents, c.currency)} (${b.percent}%)`, { size: 9.5 });
        pdf.text(right, y, b.exceeded ? `Exceeded by ${formatMoney(-b.remainingCents, c.currency)}` : `${formatMoney(b.remainingCents, c.currency)} left`, { size: 9.5, bold: b.exceeded, color: b.exceeded ? RED : INK, align: "right" });
        y -= 14;
      }
    }

    heading("Compared with earlier months");
    need(14 * 3);
    for (const p of c.previous) {
      const ym = parsePeriod(p.period);
      const name = ym ? `${MONTH_NAMES[ym.month - 1]} ${ym.year}` : p.period;
      pdf.text(MARGIN, y, name, { size: 9.5 });
      pdf.text(MARGIN + 130, y, p.totalCents === null ? "Not available" : formatMoney(p.totalCents, c.currency), { size: 9.5, color: p.totalCents === null ? MUTED : INK });
      if (p.changePercent !== null) pdf.text(right, y, `The month after: ${p.changePercent >= 0 ? "+" : ""}${p.changePercent}%`, { size: 9, color: MUTED, align: "right" });
      y -= 14;
    }
  }

  need(30);
  y -= 16;
  pdf.text(MARGIN, y, "Amounts in different currencies are never added together. Full detail is in the matching CSV and JSON files.", { size: 8, color: MUTED });
  return pdf.build(`Aturan report ${report.period}`);
}
