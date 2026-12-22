// Excel workbook for the points tracker export. Uses live formulas, so
// editing a rate or a transaction in Excel re-estimates every dependent
// total. Each formula also carries its computed result so viewers that never
// recalculate (Quick Look, phone previews) still show the right numbers.

import ExcelJS from "exceljs";
import { displayRate } from "./money";
import type { AccountData } from "./queries";

const MONEY = '"$"#,##0.00';
const POINTS = "#,##0";
const RATE = "0.00##";
const DAY = "yyyy-mm-dd";

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F4F7" } };

function styleHeader(sheet: ExcelJS.Worksheet) {
  const row = sheet.getRow(1);
  row.font = { bold: true };
  row.fill = HEADER_FILL;
  row.alignment = { vertical: "middle" };
  row.height = 20;
}

export async function accountsToXlsx(all: AccountData[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Points Tracker";
  workbook.created = new Date();

  // Sheets are created up front so the summary, which references the others,
  // stays first in the tab order.
  const summary = workbook.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 1 }] });
  const txSheet = workbook.addWorksheet("Transactions", { views: [{ state: "frozen", ySplit: 1 }] });
  const rateSheet = workbook.addWorksheet("Rates", { views: [{ state: "frozen", ySplit: 1 }] });

  // --- Transactions: one row per charge, oldest first like a ledger.
  txSheet.columns = [
    { header: "Account", key: "account", width: 20 },
    { header: "Date", key: "date", width: 12, style: { numFmt: DAY } },
    { header: "Merchant", key: "merchant", width: 26 },
    { header: "Category", key: "category", width: 16 },
    { header: "Spent", key: "spent", width: 14, style: { numFmt: MONEY } },
    { header: "Status", key: "status", width: 10 },
    { header: "Points posted", key: "posted", width: 14, style: { numFmt: POINTS } },
    { header: "Rate (pts per $1)", key: "rate", width: 16, style: { numFmt: RATE } },
    { header: "Points pending (est.)", key: "pending", width: 20, style: { numFmt: POINTS } },
  ];
  styleHeader(txSheet);

  let row = 2;
  for (const { account, transactions, summary: s } of all) {
    const rates = new Map(s.merchants.map((m) => [m.merchant, m.rate]));
    for (const tx of [...transactions].reverse()) {
      const pending = tx.points === null;
      txSheet.addRow({
        account: account.name,
        date: new Date(`${tx.occurredOn}T00:00:00Z`),
        merchant: tx.merchant,
        category: tx.category ?? "",
        spent: tx.amountCents / 100,
        status: pending ? "Pending" : "Posted",
        posted: pending ? null : tx.points,
        rate: pending ? Number(rates.get(tx.merchant) ?? account.defaultRate) : null,
        pending: pending
          ? { formula: `IF(E${row}>0,ROUND(E${row}*H${row},0),0)`, result: s.estimates.get(tx.id) ?? 0 }
          : null,
      });
      row += 1;
    }
  }
  const last = Math.max(row - 1, 2);
  txSheet.autoFilter = { from: "A1", to: `I${last}` };

  // --- Summary: one row per account, all SUMIFS over Transactions.
  summary.columns = [
    { header: "Account", key: "account", width: 22 },
    { header: "Points posted", key: "posted", width: 15, style: { numFmt: POINTS } },
    { header: "Points pending (est.)", key: "pending", width: 20, style: { numFmt: POINTS } },
    { header: "Total once posted", key: "total", width: 18, style: { numFmt: POINTS } },
    { header: "Spent", key: "spent", width: 16, style: { numFmt: MONEY } },
    { header: "Bank balance", key: "bank", width: 15, style: { numFmt: POINTS } },
    { header: "Bank minus posted", key: "diff", width: 18, style: { numFmt: POINTS } },
  ];
  styleHeader(summary);

  const col = (letter: string) => `Transactions!$${letter}$2:$${letter}$${last}`;
  all.forEach(({ account, summary: s }, index) => {
    const r = index + 2;
    const match = `${col("A")},$A${r}`;
    summary.addRow({
      account: account.name,
      posted: { formula: `SUMIFS(${col("G")},${match})`, result: s.postedPoints },
      pending: { formula: `SUMIFS(${col("I")},${match})`, result: s.pendingPoints },
      total: { formula: `B${r}+C${r}`, result: s.projectedPoints },
      spent: { formula: `SUMIFS(${col("E")},${match})`, result: (s.postedCents + s.pendingCents) / 100 },
      bank: account.bankBalance,
      diff:
        account.bankBalance === null
          ? null
          : { formula: `F${r}-B${r}`, result: account.bankBalance - s.postedPoints },
    });
  });
  if (all.length > 1) {
    const end = all.length + 1;
    const totals = summary.addRow({
      account: "All accounts",
      posted: { formula: `SUM(B2:B${end})`, result: all.reduce((t, d) => t + d.summary.postedPoints, 0) },
      pending: { formula: `SUM(C2:C${end})`, result: all.reduce((t, d) => t + d.summary.pendingPoints, 0) },
      total: { formula: `SUM(D2:D${end})`, result: all.reduce((t, d) => t + d.summary.projectedPoints, 0) },
      spent: {
        formula: `SUM(E2:E${end})`,
        result: all.reduce((t, d) => t + d.summary.postedCents + d.summary.pendingCents, 0) / 100,
      },
    });
    totals.font = { bold: true };
    totals.eachCell((cell) => (cell.border = { top: { style: "thin" } }));
  }

  // --- Rates: what each merchant earns and where that number came from.
  rateSheet.columns = [
    { header: "Account", key: "account", width: 20 },
    { header: "Merchant", key: "merchant", width: 26 },
    { header: "Rate (pts per $1)", key: "rate", width: 16, style: { numFmt: RATE } },
    { header: "Source", key: "source", width: 34 },
    { header: "Posted transactions", key: "count", width: 18 },
  ];
  styleHeader(rateSheet);
  const sourceText = { custom: "Set by you", posted: "Measured from posted points", default: "Account default" };
  for (const { account, summary: s } of all) {
    for (const m of s.merchants) {
      rateSheet.addRow({
        account: account.name,
        merchant: m.merchant,
        rate: Number(displayRate(m.rate)),
        source: sourceText[m.rateSource],
        count: m.postedCount,
      });
    }
  }

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
