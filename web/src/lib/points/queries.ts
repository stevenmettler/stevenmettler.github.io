// Database reads for the points tracker. Writes live in the route's actions.

import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  pointsAccounts,
  pointsMerchantRates,
  pointsTransactions,
  type PointsAccount,
  type PointsTransaction,
} from "@/db/schema";
import { summarizeAccount, type AccountSummary } from "./summary";

export type AccountData = {
  account: PointsAccount;
  transactions: PointsTransaction[];
  summary: AccountSummary;
};

export async function getAccounts(): Promise<PointsAccount[]> {
  return db.select().from(pointsAccounts).orderBy(asc(pointsAccounts.id));
}

/** Every account with its transactions (newest first) and computed summary. */
export async function getAllAccountData(): Promise<AccountData[]> {
  const [accounts, transactions, rates] = await Promise.all([
    getAccounts(),
    db
      .select()
      .from(pointsTransactions)
      .orderBy(desc(pointsTransactions.occurredOn), desc(pointsTransactions.id)),
    db.select().from(pointsMerchantRates),
  ]);

  return accounts.map((account) => {
    const own = transactions.filter((tx) => tx.accountId === account.id);
    const custom = new Map(
      rates.filter((r) => r.accountId === account.id).map((r) => [r.merchant, r.rate])
    );
    return {
      account,
      transactions: own,
      summary: summarizeAccount(own, custom, account.defaultRate),
    };
  });
}

export async function getAccountTransactions(accountId: number): Promise<PointsTransaction[]> {
  return db
    .select()
    .from(pointsTransactions)
    .where(eq(pointsTransactions.accountId, accountId));
}
