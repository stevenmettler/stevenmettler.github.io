// Totals, per-merchant rates and pending estimates for one account. Pure.

import { estimatePoints, rateFromRatio } from "./money";

export type SummaryTransaction = {
  id: number;
  merchant: string;
  amountCents: number;
  points: number | null;
};

export type RateSource = "custom" | "posted" | "default";

export type MerchantSummary = {
  merchant: string;
  rate: string;
  rateSource: RateSource;
  /** What the posted transactions actually earned, when there are any. */
  measuredRate: string | null;
  postedCount: number;
  postedCents: number;
  postedPoints: number;
  pendingCount: number;
  pendingCents: number;
  pendingPoints: number;
};

export type AccountSummary = {
  postedPoints: number;
  pendingPoints: number;
  projectedPoints: number;
  postedCount: number;
  pendingCount: number;
  postedCents: number;
  pendingCents: number;
  merchants: MerchantSummary[];
  /** Estimated points for each pending transaction, by id. */
  estimates: Map<number, number>;
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Pending points are estimated per merchant: a rate you set wins, then the
 * median rate that merchant's posted charges actually earned (the median
 * shrugs off a single odd rounding like $50 earning 114), then the account's
 * default.
 */
export function summarizeAccount(
  transactions: SummaryTransaction[],
  customRates: Map<string, string>,
  defaultRate: string
): AccountSummary {
  const byMerchant = new Map<string, SummaryTransaction[]>();
  for (const tx of transactions) {
    const list = byMerchant.get(tx.merchant) ?? [];
    list.push(tx);
    byMerchant.set(tx.merchant, list);
  }

  const estimates = new Map<number, number>();
  const merchants: MerchantSummary[] = [];

  for (const [merchant, rows] of byMerchant) {
    const posted = rows.filter((tx) => tx.points !== null);
    const pending = rows.filter((tx) => tx.points === null);
    const ratios = posted
      .filter((tx) => tx.amountCents > 0 && (tx.points ?? 0) > 0)
      .map((tx) => (tx.points as number) / (tx.amountCents / 100));
    const measuredRate = ratios.length ? rateFromRatio(median(ratios)) : null;

    const custom = customRates.get(merchant);
    const rate = custom ?? measuredRate ?? defaultRate;
    const rateSource: RateSource = custom ? "custom" : measuredRate ? "posted" : "default";

    let pendingPoints = 0;
    for (const tx of pending) {
      const estimate = estimatePoints(tx.amountCents, rate);
      estimates.set(tx.id, estimate);
      pendingPoints += estimate;
    }

    merchants.push({
      merchant,
      rate,
      rateSource,
      measuredRate,
      postedCount: posted.length,
      postedCents: posted.reduce((sum, tx) => sum + tx.amountCents, 0),
      postedPoints: posted.reduce((sum, tx) => sum + (tx.points ?? 0), 0),
      pendingCount: pending.length,
      pendingCents: pending.reduce((sum, tx) => sum + tx.amountCents, 0),
      pendingPoints,
    });
  }

  merchants.sort(
    (a, b) =>
      b.postedPoints + b.pendingPoints - (a.postedPoints + a.pendingPoints) ||
      a.merchant.localeCompare(b.merchant)
  );

  const sum = (pick: (m: MerchantSummary) => number) =>
    merchants.reduce((total, m) => total + pick(m), 0);
  const postedPoints = sum((m) => m.postedPoints);
  const pendingPoints = sum((m) => m.pendingPoints);

  return {
    postedPoints,
    pendingPoints,
    projectedPoints: postedPoints + pendingPoints,
    postedCount: sum((m) => m.postedCount),
    pendingCount: sum((m) => m.pendingCount),
    postedCents: sum((m) => m.postedCents),
    pendingCents: sum((m) => m.pendingCents),
    merchants,
    estimates,
  };
}
