"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth, isOwnerSession } from "@/auth";
import { db } from "@/db";
import { churningEntries } from "@/db/schema";
import { todayInZone } from "@/lib/goal-progress";
import { earnedCents, parseMoney, parseRate } from "@/lib/churning-math";
import type { ChurningKind } from "@/lib/churning";

// The layout already gates the route, but every action re-checks: an action is
// a public endpoint, not something only reachable through its own page.
async function requireOwner() {
  const session = await auth();
  if (!isOwnerSession(session)) throw new Error("Unauthorized");
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function readText(formData: FormData, field: string, max: number): string {
  return String(formData.get(field) ?? "").trim().slice(0, max);
}

function readId(formData: FormData): number {
  const id = Number(formData.get("entryId"));
  if (!Number.isInteger(id) || id <= 0) throw new Error("Invalid id");
  return id;
}

function readMoney(formData: FormData, field: string, label: string): number {
  const cents = parseMoney(String(formData.get(field) ?? ""));
  if (cents === null) throw new Error(`${label} must be a dollar amount like 5000 or 5,000.00`);
  return cents;
}

/**
 * The fields shared by both kinds of entry. A deposit derives its return from
 * amount and rate; a totals row takes both figures as typed.
 */
function readEntry(formData: FormData) {
  const kind: ChurningKind = formData.get("kind") === "totals" ? "totals" : "deposit";
  const account = readText(formData, "account", 80);
  if (!account) throw new Error("Account is required");

  const day = readText(formData, "occurredOn", 10) || todayInZone();
  if (!ISO_DAY.test(day)) throw new Error(`Invalid date: ${day}`);

  const amountCents = readMoney(formData, "amount", "Deposited");
  const note = readText(formData, "note", 280) || null;

  if (kind === "totals") {
    return {
      kind,
      account,
      occurredOn: day,
      amountCents,
      ratePercent: null,
      earnedCents: readMoney(formData, "earned", "Earned"),
      note,
    };
  }

  const rate = parseRate(String(formData.get("rate") ?? ""));
  if (rate === null) throw new Error("Rate must be a percentage like 2.3");
  return {
    kind,
    account,
    occurredOn: day,
    amountCents,
    ratePercent: rate,
    earnedCents: earnedCents(amountCents, rate),
    note,
  };
}

export async function addEntry(formData: FormData) {
  await requireOwner();
  await db.insert(churningEntries).values(readEntry(formData));
  redirect("/churning");
}

export async function updateEntry(formData: FormData) {
  await requireOwner();
  await db
    .update(churningEntries)
    .set({ ...readEntry(formData), updatedAt: new Date() })
    .where(eq(churningEntries.id, readId(formData)));
  redirect("/churning");
}

export async function deleteEntry(formData: FormData) {
  await requireOwner();
  await db.delete(churningEntries).where(eq(churningEntries.id, readId(formData)));
  redirect("/churning");
}
