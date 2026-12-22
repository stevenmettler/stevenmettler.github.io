// Excel workbook for the /churning export. Built with live formulas rather
// than pasted values, so editing a deposit or rate in Excel updates every
// total that depends on it. Each formula also carries its computed result, so
// viewers that never recalculate (Quick Look, mobile previews) still show the
// right numbers.

import ExcelJS from "exceljs";
import type { ChurningEntry } from "@/db/schema";
import { totalsByAccount } from "./churning";

const MONEY = '"$"#,##0.00';
const PERCENT = "0.00##%";
const DAY = "yyyy-mm-dd";

export async function entriesToXlsx(entries: ChurningEntry[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "stevenmettler.com";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Entries", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [
    { header: "Date", key: "date", width: 12, style: { numFmt: DAY } },
    { header: "Account", key: "account", width: 24 },
    { header: "Type", key: "type", width: 10 },
    { header: "Deposited", key: "amount", width: 15, style: { numFmt: MONEY } },
    { header: "Rate", key: "rate", width: 10, style: { numFmt: PERCENT } },
    { header: "Earned", key: "earned", width: 13, style: { numFmt: MONEY } },
    { header: "Note", key: "note", width: 40 },
  ];
  sheet.getRow(1).font = { bold: true };

  // Oldest first reads like a ledger.
  const ledger = [...entries].reverse();
  ledger.forEach((entry, index) => {
    const row = index + 2;
    const earned = entry.earnedCents / 100;
    sheet.addRow({
      date: new Date(`${entry.occurredOn}T00:00:00Z`),
      account: entry.account,
      type: entry.kind === "totals" ? "totals" : "deposit",
      amount: entry.amountCents / 100,
      rate: entry.ratePercent === null ? null : Number(entry.ratePercent) / 100,
      earned:
        entry.ratePercent === null
          ? earned
          : { formula: `ROUND(D${row}*E${row},2)`, result: earned },
      note: entry.note ?? "",
    });
  });

  const last = ledger.length + 1;
  const total = ledger.reduce(
    (sum, entry) => ({
      amount: sum.amount + entry.amountCents,
      earned: sum.earned + entry.earnedCents,
    }),
    { amount: 0, earned: 0 }
  );
  if (ledger.length > 0) {
    sheet.autoFilter = { from: "A1", to: `G${last}` };
    const totalRow = sheet.addRow({
      account: "Total",
      amount: { formula: `SUM(D2:D${last})`, result: total.amount / 100 },
      earned: { formula: `SUM(F2:F${last})`, result: total.earned / 100 },
    });
    totalRow.font = { bold: true };
    totalRow.getCell("amount").border = { top: { style: "thin" } };
    totalRow.getCell("earned").border = { top: { style: "thin" } };
  }

  const summary = workbook.addWorksheet("By account", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  summary.columns = [
    { header: "Account", key: "account", width: 24 },
    { header: "Deposited", key: "amount", width: 15, style: { numFmt: MONEY } },
    { header: "Earned", key: "earned", width: 13, style: { numFmt: MONEY } },
    { header: "Effective rate", key: "rate", width: 14, style: { numFmt: PERCENT } },
    { header: "Entries", key: "entries", width: 9 },
  ];
  summary.getRow(1).font = { bold: true };

  const range = (column: string) => `Entries!$${column}$2:$${column}$${last}`;
  totalsByAccount(entries).forEach((account, index) => {
    const row = index + 2;
    const match = `$A${row}`;
    summary.addRow({
      account: account.account,
      amount: {
        formula: `SUMIF(${range("B")},${match},${range("D")})`,
        result: account.amountCents / 100,
      },
      earned: {
        formula: `SUMIF(${range("B")},${match},${range("F")})`,
        result: account.earnedCents / 100,
      },
      rate: {
        formula: `IF(B${row}=0,"",C${row}/B${row})`,
        result: account.amountCents > 0 ? account.earnedCents / account.amountCents : "",
      },
      entries: {
        formula: `COUNTIF(${range("B")},${match})`,
        result: account.entries,
      },
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}
