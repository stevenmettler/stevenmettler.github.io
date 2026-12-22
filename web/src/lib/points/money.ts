// Money, points and rate arithmetic for the points tracker. Pure: no database
// or framework imports.
//
// Amounts are integer cents. Rates are points per dollar kept as decimal
// strings ("2.3" means 2.3 points per $1) and turned into fixed-point integers
// before any math, so $5,000 at 2.3 is exactly 11,500 points.

/** Decimal places a rate may carry. Matches the numeric(9, 4) columns. */
export const RATE_SCALE = 4;
const RATE_FACTOR = 10 ** RATE_SCALE;

/**
 * Parses a dollar amount typed by a person: "5000", "5,000.00", "$5000.5",
 * "-$12.50". Returns integer cents, or null when it is not an amount.
 */
export function parseMoney(input: string): number | null {
  const match = /^([-−+]?)\s*\$?\s*([\d,]*\d(?:\.\d{1,2})?|\.\d{1,2})$/.exec(input.trim());
  if (!match) return null;
  const [whole, fraction = ""] = match[2].replaceAll(",", "").split(".");
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return match[1] === "-" || match[1] === "−" ? -cents : cents;
}

/** Parses a whole number of points: "11500", "11,500", "-200". */
export function parsePoints(input: string): number | null {
  const text = input.trim().replaceAll(",", "").replace("−", "-");
  if (!/^-?\d+$/.test(text)) return null;
  const points = Number(text);
  return Number.isSafeInteger(points) && Math.abs(points) <= 2_000_000_000 ? points : null;
}

/**
 * Parses a points-per-dollar rate: "2.3", "2.3x", "1.75". Returns the
 * canonical decimal string the database stores, or null.
 */
export function parseRate(input: string): string | null {
  const text = input.trim().replace(/\s*(x|pts?\/?\$?|%)$/i, "").trim();
  if (!/^\d*(\.\d*)?$/.test(text) || !/\d/.test(text)) return null;
  const [whole = "", fraction = ""] = text.split(".");
  if (fraction.length > RATE_SCALE) return null;
  const units = Number(whole || "0") * RATE_FACTOR + Number(fraction.padEnd(RATE_SCALE, "0"));
  return units > 0 && units < 1000 * RATE_FACTOR ? formatRateUnits(units) : null;
}

function rateUnits(rate: string): number {
  const [whole = "0", fraction = ""] = rate.split(".");
  return Number(whole) * RATE_FACTOR + Number(fraction.padEnd(RATE_SCALE, "0").slice(0, RATE_SCALE));
}

function formatRateUnits(units: number): string {
  const whole = Math.floor(units / RATE_FACTOR);
  const fraction = String(units % RATE_FACTOR).padStart(RATE_SCALE, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

/** Normalizes a stored numeric ("2.3000") to how a person writes it ("2.3"). */
export function displayRate(rate: string): string {
  return formatRateUnits(rateUnits(rate));
}

/** A measured ratio (e.g. 11500 / 5000) as a rate string, to RATE_SCALE places. */
export function rateFromRatio(ratio: number): string {
  return formatRateUnits(Math.round(ratio * RATE_FACTOR));
}

/**
 * Points a charge should earn at a rate, rounded to the nearest point.
 * Integer math: 500000 cents at "2.3" is exactly 11500. Credits earn nothing
 * here; a refund's clawback is whatever the bank posts.
 */
export function estimatePoints(amountCents: number, rate: string): number {
  if (amountCents <= 0) return 0;
  const divisor = 100 * RATE_FACTOR;
  return Math.floor((amountCents * rateUnits(rate) + divisor / 2) / divisor);
}

/** Cents as dollars: 500000 is "$5,000.00", -250 is "-$2.50". */
export function formatMoney(cents: number, { whole = false } = {}): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  if (whole) return `${sign}$${Math.round(abs / 100).toLocaleString("en-US")}`;
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** Cents as a plain decimal for form fields: 500000 is "5000.00". */
export function centsToDecimal(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** 225483 becomes "225,483". */
export function formatPoints(points: number): string {
  return points.toLocaleString("en-US");
}
