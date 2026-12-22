"use client";

import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { importTransactions } from "./actions";
import s from "./points.module.css";
import { formatDay } from "@/lib/points/format";
import { formatMoney, formatPoints } from "@/lib/points/money";
import { parseTransactions } from "@/lib/points/parse";
import { planSync, type ExistingRow } from "@/lib/points/sync";

/**
 * Paste-from-the-bank import. Parses and reconciles on every keystroke with
 * the same functions the server runs, so the preview states exactly what the
 * import will do before anything is saved.
 */
export function ImportBox({
  accountId,
  accountName,
  existing,
  today,
}: {
  accountId: number;
  accountName: string;
  existing: ExistingRow[];
  today: string;
}) {
  const [paste, setPaste] = useState("");
  const parsed = useMemo(() => parseTransactions(paste, today), [paste, today]);
  const plan = useMemo(() => planSync(existing, parsed.transactions), [existing, parsed]);
  const found = parsed.transactions.length;
  const withPoints = parsed.transactions.filter((tx) => tx.points !== null).length;
  const changes = plan.inserts.length + plan.updates.length;

  return (
    <form action={importTransactions} className={s.importForm}>
      <input type="hidden" name="accountId" value={accountId} />
      <ol className={s.steps}>
        <li>Open the transaction list on your card&apos;s website.</li>
        <li>Select the transactions and copy them (⌘C).</li>
        <li>Paste below. Already-tracked ones are skipped automatically.</li>
      </ol>
      <label className={s.srOnly} htmlFor="paste">
        Transactions copied from your bank
      </label>
      <textarea
        id="paste"
        name="paste"
        className={s.textarea}
        value={paste}
        onChange={(event) => setPaste(event.target.value)}
        placeholder={"Dec 18\n2026\nPolymarket Clearing\nMiscellaneous\n-$5,000.00\n11500 pts"}
        rows={6}
        spellCheck={false}
      />

      {paste.trim() ? (
        <div className={s.preview} aria-live="polite">
          {found === 0 ? (
            <p className={s.previewEmpty}>
              No transactions recognized yet. Each one needs a date, a merchant and an
              amount like -$5,000.00.
            </p>
          ) : (
            <>
              <div className={s.previewStats}>
                <span>
                  <b>{found}</b> found
                </span>
                <span className={s.dotPosted}>{withPoints} with points</span>
                <span className={s.dotPending}>{found - withPoints} pending</span>
                {parsed.skipped.length ? (
                  <span className={s.muted} title={parsed.skipped.join("\n")}>
                    {parsed.skipped.length} line{parsed.skipped.length === 1 ? "" : "s"} ignored
                  </span>
                ) : null}
              </div>
              <div className={s.previewTableWrap}>
                <table className={s.previewTable}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Merchant</th>
                      <th className={s.right}>Spent</th>
                      <th className={s.right}>Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.transactions.map((tx, index) => (
                      <tr key={index}>
                        <td>{formatDay(tx.occurredOn, { weekday: false })}</td>
                        <td>{tx.merchant}</td>
                        <td className={s.right}>{formatMoney(tx.amountCents)}</td>
                        <td className={s.right}>
                          {tx.points === null ? (
                            <span className={s.badgePending}>Pending</span>
                          ) : (
                            formatPoints(tx.points)
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={s.planLine}>
                Importing into <b>{accountName}</b> will add <b>{plan.inserts.length}</b> new,
                update <b>{plan.updates.length}</b> with newly posted points, and skip{" "}
                <b>{plan.unchanged}</b> already tracked.
              </p>
            </>
          )}
        </div>
      ) : null}

      <div className={s.formActions}>
        <ImportButton disabled={changes === 0} count={changes} />
        {paste ? (
          <button type="button" className={s.buttonGhost} onClick={() => setPaste("")}>
            Clear
          </button>
        ) : null}
      </div>
    </form>
  );
}

function ImportButton({ disabled, count }: { disabled: boolean; count: number }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={s.buttonPrimary} disabled={disabled || pending}>
      {pending
        ? "Importing…"
        : count > 0
          ? `Import ${count} change${count === 1 ? "" : "s"}`
          : "Import transactions"}
    </button>
  );
}
