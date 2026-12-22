// Money and rate arithmetic for /churning. Pure, no database or framework
// imports, so the rounding rules can be reasoned about on their own.
//
// Amounts are integer cents. Rates are percentages kept as decimal strings
// ("2.3" means 2.3%) and turned into fixed-point integers before any math, so
// $5,000 at 2.3% is exactly $115.00 rather than 114.99999999999999.

/** Decimal places a rate may carry. Matches the numeric(9, 4) column. */
export const RATE_SCALE = 4;
const RATE_FACTOR = 10 ** RATE_SCALE;

/**
 * Parses a dollar amount typed by a person: "5000", "5,000.00", "$5000.5".
 * Returns integer cents, or null when the text is not a non-negative amount
 * with at most two decimal places.
 */
export function parseMoney(input: string): number | null {
  const text = input.trim().replace(/^\$/, "").replaceAll(",", "");
  if (!/^\d+(\.\d{0,2})?$/.test(text) && !/^\.\d{1,2}$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * Parses a percentage typed by a person: "2.3", "2.3%", ".5". Returns the
 * canonical decimal string the database stores, or null when the text is not
 * a non-negative rate with at most RATE_SCALE decimal places.
 */
export function parseRate(input: string): string | null {
  const text = input.trim().replace(/%$/, "").trim();
  if (!/^\d*(\.\d*)?$/.test(text) || !/\d/.test(text)) return null;
  const [whole = "", fraction = ""] = text.split(".");
  if (fraction.length > RATE_SCALE) return null;
  return formatRate(Number(whole || "0") * RATE_FACTOR + Number(fraction.padEnd(RATE_SCALE, "0")));
}

/** A rate string as a fixed-point integer, e.g. "2.3" becomes 23000. */
function rateUnits(rate: string): number {
  const [whole = "0", fraction = ""] = rate.split(".");
  return Number(whole) * RATE_FACTOR + Number(fraction.padEnd(RATE_SCALE, "0").slice(0, RATE_SCALE));
}

/** Fixed-point rate units back to the shortest decimal string: 23000 is "2.3". */
function formatRate(units: number): string {
  const whole = Math.floor(units / RATE_FACTOR);
  const fraction = String(units % RATE_FACTOR).padStart(RATE_SCALE, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

/** Normalizes a stored numeric ("2.3000") to how a person writes it ("2.3"). */
export function displayRate(rate: string): string {
  return formatRate(rateUnits(rate));
}

/**
 * What a deposit returns at a rate, in cents, rounded half away from zero to
 * the nearest cent. Integer math throughout: 500000 cents at "2.3" is 11500.
 */
export function earnedCents(amountCents: number, rate: string): number {
  const exact = amountCents * rateUnits(rate);
  const divisor = 100 * RATE_FACTOR;
  return Math.floor((exact + divisor / 2) / divisor);
}

/** Cents as dollars for display: 11500 becomes "$115.00". */
export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** Cents as a plain decimal for form fields and spreadsheets: 11500 is "115.00". */
export function centsToDecimal(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** Earned over deposited as a percentage, or null when nothing was deposited. */
export function effectiveRate(amountCents: number, earned: number): number | null {
  return amountCents > 0 ? (earned / amountCents) * 100 : null;
}
