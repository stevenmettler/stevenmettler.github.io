// Decides what an import changes. Pure, so the rules are testable alone.
//
// A bank lists many identical-looking charges (twelve $5,000.00 charges at the
// same merchant on the same day), so there is no unique id to match on.
// Instead rows are grouped by day + merchant + amount and matched by count:
//
//   - pasting the same list twice changes nothing,
//   - pasting it again after points post fills in the points on pending rows,
//   - a paste with more matching charges than are tracked adds the extras,
//   - a paste with fewer leaves the tracked rows alone (it may be partial),
//   - a posted row is never turned back into a pending one, and a pending
//     charge in the paste never "matches" a posted one, so pasting the posted
//     and pending lists separately still counts every charge.

import type { ParsedTransaction } from "./parse";

export type ExistingRow = {
  id: number;
  occurredOn: string;
  merchant: string;
  amountCents: number;
  points: number | null;
};

export type SyncPlan = {
  inserts: ParsedTransaction[];
  updates: { id: number; points: number }[];
  unchanged: number;
};

function key(row: { occurredOn: string; merchant: string; amountCents: number }): string {
  return `${row.occurredOn}|${row.merchant.trim().toLowerCase()}|${row.amountCents}`;
}

function group<T extends ExistingRow | ParsedTransaction>(rows: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const list = groups.get(key(row)) ?? [];
    list.push(row);
    groups.set(key(row), list);
  }
  return groups;
}

export function planSync(existing: ExistingRow[], incoming: ParsedTransaction[]): SyncPlan {
  const tracked = group(existing);
  const plan: SyncPlan = { inserts: [], updates: [], unchanged: 0 };

  for (const [groupKey, rows] of group(incoming)) {
    const current = tracked.get(groupKey) ?? [];
    const posted = current.filter((row) => row.points !== null);
    const pending = current.filter((row) => row.points === null);
    const take = (pool: ExistingRow[], match: (row: ExistingRow) => boolean) => {
      const index = pool.findIndex(match);
      return index === -1 ? undefined : pool.splice(index, 1)[0];
    };

    // 1. Posted charges already tracked with the same points.
    const leftover: ParsedTransaction[] = [];
    for (const row of rows.filter((r) => r.points !== null)) {
      if (take(posted, (p) => p.points === row.points)) plan.unchanged += 1;
      else leftover.push(row);
    }
    // 2. Newly posted: fill in a pending row, else correct a posted row whose
    //    points changed, else it is a new charge.
    for (const row of leftover) {
      const match = take(pending, () => true) ?? take(posted, () => true);
      if (match) plan.updates.push({ id: match.id, points: row.points as number });
      else plan.inserts.push(row);
    }
    // 3. Pending charges only ever match pending rows.
    for (const row of rows.filter((r) => r.points === null)) {
      if (take(pending, () => true)) plan.unchanged += 1;
      else plan.inserts.push(row);
    }
  }

  return plan;
}
