"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth, isOwnerSession } from "@/auth";
import { db } from "@/db";
import { pointsAccounts, pointsMerchantRates, pointsTransactions } from "@/db/schema";
import { todayInZone } from "@/lib/goal-progress";
import { parseMoney, parsePoints, parseRate } from "@/lib/points/money";
import { parseTransactions } from "@/lib/points/parse";
import { getAccountTransactions } from "@/lib/points/queries";
import { planSync } from "@/lib/points/sync";

// The layout already gates the route, but every action re-checks: an action is
// a public endpoint, not something only reachable through its own page.
async function requireOwner() {
  const session = await auth();
  if (!isOwnerSession(session)) throw new Error("Unauthorized");
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Back to the page with a message banner. Messages are fixed UI copy. */
function back(accountId: number | null, params: Record<string, string> = {}): never {
  const query = new URLSearchParams({
    ...(accountId ? { account: String(accountId) } : {}),
    ...params,
  });
  const qs = query.toString();
  redirect(`/churning${qs ? `?${qs}` : ""}`);
}

function fail(accountId: number | null, message: string): never {
  back(accountId, { error: message });
}

function text(formData: FormData, field: string, max: number): string {
  return String(formData.get(field) ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function id(formData: FormData, field: string): number {
  const value = Number(formData.get(field));
  if (!Number.isInteger(value) || value <= 0) throw new Error(`Invalid ${field}`);
  return value;
}

async function accountExists(accountId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: pointsAccounts.id })
    .from(pointsAccounts)
    .where(eq(pointsAccounts.id, accountId))
    .limit(1);
  return Boolean(row);
}

// --- Accounts ------------------------------------------------------------

export async function createAccount(formData: FormData) {
  await requireOwner();
  const name = text(formData, "name", 60);
  if (!name) fail(null, "Give the account a name, like \"Steven's card\".");
  const rate = parseRate(String(formData.get("defaultRate") ?? "") || "2.3");
  if (!rate) fail(null, "The earning rate should be points per dollar, like 2.3.");

  const [row] = await db
    .insert(pointsAccounts)
    .values({ name, defaultRate: rate })
    .returning({ id: pointsAccounts.id });
  back(row.id, { done: "account" });
}

export async function updateAccount(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  const name = text(formData, "name", 60);
  if (!name) fail(accountId, "The account name can't be empty.");
  const rate = parseRate(String(formData.get("defaultRate") ?? ""));
  if (!rate) fail(accountId, "The default rate should be points per dollar, like 2.3.");

  await db
    .update(pointsAccounts)
    .set({ name, defaultRate: rate })
    .where(eq(pointsAccounts.id, accountId));
  back(accountId, { done: "saved" });
}

export async function deleteAccount(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  if (formData.get("confirm") !== "on") {
    fail(accountId, "Tick the box to confirm deleting this account.");
  }
  await db.delete(pointsAccounts).where(eq(pointsAccounts.id, accountId));
  back(null, { done: "deleted" });
}

export async function setBankBalance(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  const raw = String(formData.get("bankBalance") ?? "").trim();
  const balance = raw === "" ? null : parsePoints(raw);
  if (raw !== "" && balance === null) {
    fail(accountId, "The bank balance should be a whole number of points, like 225,483.");
  }
  await db
    .update(pointsAccounts)
    .set({ bankBalance: balance, bankBalanceOn: balance === null ? null : todayInZone() })
    .where(eq(pointsAccounts.id, accountId));
  back(accountId, { done: "balance" });
}

// --- Transactions --------------------------------------------------------

/**
 * Imports transactions pasted from the bank. The text is parsed again here
 * rather than trusting the client's preview, then reconciled against what is
 * already tracked so a repeat paste never double-counts.
 */
export async function importTransactions(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  if (!(await accountExists(accountId))) fail(null, "That account no longer exists.");

  const raw = String(formData.get("paste") ?? "").slice(0, 500_000);
  const { transactions } = parseTransactions(raw, todayInZone());
  if (transactions.length === 0) {
    fail(accountId, "No transactions found in that paste. Copy the list straight from your card's website and try again.");
  }

  const plan = planSync(await getAccountTransactions(accountId), transactions);
  await db.transaction(async (tx) => {
    if (plan.inserts.length) {
      await tx
        .insert(pointsTransactions)
        .values(plan.inserts.map((row) => ({ ...row, accountId })));
    }
    for (const update of plan.updates) {
      await tx
        .update(pointsTransactions)
        .set({ points: update.points, updatedAt: new Date() })
        .where(and(eq(pointsTransactions.id, update.id), eq(pointsTransactions.accountId, accountId)));
    }
  });

  back(accountId, {
    done: "import",
    added: String(plan.inserts.length),
    updated: String(plan.updates.length),
    same: String(plan.unchanged),
  });
}

function readTransaction(formData: FormData, accountId: number) {
  const occurredOn = text(formData, "occurredOn", 10) || todayInZone();
  if (!ISO_DAY.test(occurredOn)) fail(accountId, "Pick a date for the transaction.");
  const merchant = text(formData, "merchant", 120);
  if (!merchant) fail(accountId, "Add the merchant name, as the bank shows it.");
  const amountCents = parseMoney(String(formData.get("amount") ?? ""));
  if (amountCents === null) fail(accountId, "Amount spent should look like 5000 or 5,000.00.");
  const rawPoints = String(formData.get("points") ?? "").trim();
  const points = rawPoints === "" ? null : parsePoints(rawPoints);
  if (rawPoints !== "" && points === null) {
    fail(accountId, "Points should be a whole number. Leave it blank if they're still pending.");
  }
  return { occurredOn, merchant, amountCents, points, category: text(formData, "category", 80) || null };
}

export async function addTransaction(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  if (!(await accountExists(accountId))) fail(null, "That account no longer exists.");
  await db.insert(pointsTransactions).values({ ...readTransaction(formData, accountId), accountId });
  back(accountId, { done: "added" });
}

export async function updateTransaction(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  await db
    .update(pointsTransactions)
    .set({ ...readTransaction(formData, accountId), updatedAt: new Date() })
    .where(
      and(
        eq(pointsTransactions.id, id(formData, "transactionId")),
        eq(pointsTransactions.accountId, accountId)
      )
    );
  back(accountId, { done: "saved" });
}

export async function deleteTransaction(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  await db
    .delete(pointsTransactions)
    .where(
      and(
        eq(pointsTransactions.id, id(formData, "transactionId")),
        eq(pointsTransactions.accountId, accountId)
      )
    );
  back(accountId, { done: "removed" });
}


// --- Rates ---------------------------------------------------------------

/** Sets a merchant's rate, or clears it back to automatic when left blank. */
export async function setMerchantRate(formData: FormData) {
  await requireOwner();
  const accountId = id(formData, "accountId");
  const merchant = text(formData, "merchant", 120);
  if (!merchant) fail(accountId, "Missing merchant.");
  const raw = String(formData.get("rate") ?? "").trim();

  if (raw === "" || formData.get("reset") === "1") {
    await db
      .delete(pointsMerchantRates)
      .where(and(eq(pointsMerchantRates.accountId, accountId), eq(pointsMerchantRates.merchant, merchant)));
    back(accountId, { done: "rate" });
  }

  const rate = parseRate(raw);
  if (!rate) fail(accountId, "Rates are points per dollar, like 2.3.");
  await db
    .insert(pointsMerchantRates)
    .values({ accountId, merchant, rate })
    .onConflictDoUpdate({
      target: [pointsMerchantRates.accountId, pointsMerchantRates.merchant],
      set: { rate },
    });
  back(accountId, { done: "rate" });
}
