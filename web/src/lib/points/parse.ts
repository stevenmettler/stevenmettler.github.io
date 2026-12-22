// Turns transactions copied from a bank's website into structured rows.
// Pure: no database or framework imports, so the client can preview a paste
// with exactly the logic the server imports it with.
//
// The expected shape is one field per line, as the card site renders it:
//
//   Dec 18            <- date (the year may be on the next line or inline)
//   2026
//   Polymarket Clearing   <- merchant
//   Miscellaneous         <- category (optional)
//   -$5,000.00            <- amount, negative for a charge
//   11500 pts             <- points, or "Pending pts" (optional)
//
// Anything that does not fit, such as a "Posted Transactions" heading, is
// skipped and reported back so nothing disappears silently.

export type ParsedTransaction = {
  occurredOn: string;
  merchant: string;
  category: string | null;
  /** Spend in cents: positive for a charge, negative for a credit. */
  amountCents: number;
  /** Points the bank awarded, or null while they are pending. */
  points: number | null;
};

export type ParseResult = {
  transactions: ParsedTransaction[];
  skipped: string[];
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const DATE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i;
const NUMERIC_DATE = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/;
const YEAR = /^(\d{4})$/;
const AMOUNT = /^([-−+]?)\s*\$\s*([\d,]*\d\.\d{2})$/;
const POINTS = /^(?:([-−]?[\d,]+)|(pending))\s*(?:pts?|points?)?$/i;

type DateParts = { month: number; day: number; year: number | null };

function matchDate(line: string): DateParts | null {
  const named = DATE.exec(line);
  if (named) {
    return {
      month: MONTHS.indexOf(named[1].toLowerCase().slice(0, 3)) + 1,
      day: Number(named[2]),
      year: named[3] ? Number(named[3]) : null,
    };
  }
  const numeric = NUMERIC_DATE.exec(line);
  if (numeric) {
    const year = numeric[3] ? Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]) : null;
    return { month: Number(numeric[1]), day: Number(numeric[2]), year };
  }
  return null;
}

function isoDay({ month, day, year }: DateParts, today: string): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  let y = year ?? Number(today.slice(0, 4));
  // With no year given, a date after today must be from last year.
  if (year === null && `${y}-${pad(month)}-${pad(day)}` > today) y -= 1;
  const iso = `${y}-${pad(month)}-${pad(day)}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return check.getUTCDate() === day ? iso : null;
}

function matchAmount(line: string): number | null {
  const match = AMOUNT.exec(line);
  if (!match) return null;
  const [whole, fraction] = match[2].replaceAll(",", "").split(".");
  const cents = Number(whole) * 100 + Number(fraction);
  // The bank shows a charge as negative; store spend as positive.
  return match[1] === "-" || match[1] === "−" ? cents : -cents;
}

/**
 * @param today ISO date used to fill in a missing year.
 */
export function parseTransactions(text: string, today: string): ParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const transactions: ParsedTransaction[] = [];
  const skipped: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const date = matchDate(lines[i]);
    if (!date) {
      skipped.push(lines[i]);
      i += 1;
      continue;
    }

    let j = i + 1;
    if (date.year === null && j < lines.length && YEAR.test(lines[j])) {
      date.year = Number(lines[j]);
      j += 1;
    }

    // Up to three descriptive lines (merchant, category, and room for one
    // more), then the amount. A new date before an amount means this record
    // is incomplete.
    const descriptors: string[] = [];
    let amountCents: number | null = null;
    while (j < lines.length && descriptors.length <= 3) {
      const amount = matchAmount(lines[j]);
      if (amount !== null) {
        amountCents = amount;
        j += 1;
        break;
      }
      if (matchDate(lines[j])) break;
      descriptors.push(lines[j]);
      j += 1;
    }

    const occurredOn = isoDay(date, today);
    if (amountCents === null || descriptors.length === 0 || !occurredOn) {
      skipped.push(lines[i]);
      i += 1;
      continue;
    }

    let points: number | null = null;
    const pointsMatch = j < lines.length ? POINTS.exec(lines[j]) : null;
    if (pointsMatch && /pt|point|pending/i.test(lines[j])) {
      points = pointsMatch[2] ? null : Number(pointsMatch[1].replaceAll(",", "").replace("−", "-"));
      j += 1;
    }

    transactions.push({
      occurredOn,
      merchant: descriptors[0].slice(0, 120),
      category: descriptors[1]?.slice(0, 80) ?? null,
      amountCents,
      points,
    });
    i = j;
  }

  return { transactions, skipped };
}
