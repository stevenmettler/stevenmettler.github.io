// Reads for /churning. Writes live in the route's server actions.

import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { churningEntries, type ChurningEntry } from "@/db/schema";

export type ChurningKind = "deposit" | "totals";

export type ChurningTotals = {
  amountCents: number;
  earnedCents: number;
  entries: number;
};

export type AccountTotals = ChurningTotals & { account: string; lastOn: string };

/** Every entry, newest first, ties broken by insertion order. */
export async function getEntries(): Promise<ChurningEntry[]> {
  return db
    .select()
    .from(churningEntries)
    .orderBy(desc(churningEntries.occurredOn), desc(churningEntries.id));
}

export async function getEntryById(id: number): Promise<ChurningEntry | undefined> {
  const [entry] = await db
    .select()
    .from(churningEntries)
    .where(eq(churningEntries.id, id))
    .limit(1);
  return entry;
}

/** Per-account totals, the largest earner first. */
export function totalsByAccount(entries: ChurningEntry[]): AccountTotals[] {
  const byAccount = new Map<string, AccountTotals>();
  for (const entry of entries) {
    const row = byAccount.get(entry.account) ?? {
      account: entry.account,
      amountCents: 0,
      earnedCents: 0,
      entries: 0,
      lastOn: entry.occurredOn,
    };
    row.amountCents += entry.amountCents;
    row.earnedCents += entry.earnedCents;
    row.entries += 1;
    if (entry.occurredOn > row.lastOn) row.lastOn = entry.occurredOn;
    byAccount.set(entry.account, row);
  }
  return [...byAccount.values()].sort(
    (a, b) => b.earnedCents - a.earnedCents || a.account.localeCompare(b.account)
  );
}

export function grandTotals(entries: ChurningEntry[]): ChurningTotals {
  return entries.reduce<ChurningTotals>(
    (sum, entry) => ({
      amountCents: sum.amountCents + entry.amountCents,
      earnedCents: sum.earnedCents + entry.earnedCents,
      entries: sum.entries + 1,
    }),
    { amountCents: 0, earnedCents: 0, entries: 0 }
  );
}

/**
 * The rate to prefill on the next deposit: whatever was used last. This is
 * how the rate "saves for future use" without a separate settings table, and
 * it follows the owner across devices because it lives in Postgres.
 */
export async function getLastRate(): Promise<string | null> {
  const [row] = await db
    .select({ rate: churningEntries.ratePercent })
    .from(churningEntries)
    .where(sql`${churningEntries.ratePercent} is not null`)
    .orderBy(desc(churningEntries.createdAt), desc(churningEntries.id))
    .limit(1);
  return row?.rate ?? null;
}
