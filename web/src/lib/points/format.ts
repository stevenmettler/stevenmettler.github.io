// Display helpers for dates. Pure.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-18" becomes "Fri, Dec 18, 2026" (or without the year). */
export function formatDay(iso: string, { year = true, weekday = true } = {}): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const day = `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
  const withYear = year ? `${day}, ${date.getUTCFullYear()}` : day;
  return weekday ? `${WEEKDAYS[date.getUTCDay()]}, ${withYear}` : withYear;
}
