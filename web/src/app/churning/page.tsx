import { GoalsShell } from "../goals/shell";
import goals from "../goals/goals.module.css";
import { addEntry, deleteEntry, updateEntry } from "./actions";
import { EntryForm } from "./entry-form";
import styles from "./churning.module.css";
import { todayInZone } from "@/lib/goal-progress";
import {
  centsToDecimal,
  displayRate,
  effectiveRate,
  formatMoney,
} from "@/lib/churning-math";
import { getEntries, getLastRate, grandTotals, totalsByAccount } from "@/lib/churning";

export const dynamic = "force-dynamic";

export const metadata = { title: "churning" };

export default async function ChurningPage() {
  const [entries, lastRate] = await Promise.all([getEntries(), getLastRate()]);

  const today = todayInZone();
  const totals = grandTotals(entries);
  const byAccount = totalsByAccount(entries);
  const accounts = byAccount.map((row) => row.account).sort((a, b) => a.localeCompare(b));
  const overallRate = effectiveRate(totals.amountCents, totals.earnedCents);

  return (
    <GoalsShell title="Churning" note={`${today} · eastern`}>
      <section className={goals.block}>
        <div className={styles.totals}>
          <Stat label="deposited" value={formatMoney(totals.amountCents)} />
          <Stat label="earned" value={formatMoney(totals.earnedCents)} earned />
          <Stat
            label="effective rate"
            value={overallRate === null ? "-" : `${overallRate.toFixed(2)}%`}
          />
          <Stat label="entries" value={String(totals.entries)} />
        </div>
      </section>

      <section className={goals.block}>
        <p className={goals.blockLabel}>Add a deposit</p>
        <EntryForm
          kind="deposit"
          action={addEntry}
          accounts={accounts}
          submitLabel="add"
          defaults={{
            occurredOn: today,
            account: accounts.length === 1 ? accounts[0] : undefined,
            rate: lastRate ? displayRate(lastRate) : "",
          }}
        />
        <p className={goals.hint}>
          The rate is remembered: the next deposit starts with the last rate you used.
        </p>
      </section>

      <section className={goals.block}>
        <details>
          <summary className={goals.disclosure}>Enter current totals</summary>
          <div className={goals.disclosureBody}>
            <EntryForm
              kind="totals"
              action={addEntry}
              accounts={accounts}
              submitLabel="add totals"
              defaults={{ occurredOn: today }}
            />
            <p className={goals.hint}>
              For what an account already holds or has earned, typed in as-is with no
              rate. It counts toward the totals like any deposit.
            </p>
          </div>
        </details>
      </section>

      {byAccount.length > 0 ? (
        <section className={goals.block}>
          <p className={goals.blockLabel}>By account</p>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>account</th>
                  <th className={styles.num}>deposited</th>
                  <th className={styles.num}>earned</th>
                  <th className={styles.num}>rate</th>
                  <th className={`${styles.num} ${styles.hideNarrow}`}>last</th>
                </tr>
              </thead>
              <tbody>
                {byAccount.map((row) => {
                  const rate = effectiveRate(row.amountCents, row.earnedCents);
                  return (
                    <tr key={row.account}>
                      <td>{row.account}</td>
                      <td className={styles.num}>{formatMoney(row.amountCents)}</td>
                      <td className={`${styles.num} ${styles.earned}`}>
                        {formatMoney(row.earnedCents)}
                      </td>
                      <td className={`${styles.num} ${styles.muted}`}>
                        {rate === null ? "-" : `${rate.toFixed(2)}%`}
                      </td>
                      <td className={`${styles.num} ${styles.muted} ${styles.hideNarrow}`}>
                        {row.lastOn}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className={goals.block}>
        <div className={goals.blockHead}>
          <p className={goals.blockLabel}>Entries</p>
          {entries.length > 0 ? (
            <div className={goals.exports}>
              <a href="/churning/export" download>
                export .xlsx
              </a>
            </div>
          ) : null}
        </div>
        {entries.length === 0 ? (
          <p className={goals.empty}>
            Nothing tracked yet. Add a deposit above, or enter current totals to start
            from what you already have.
          </p>
        ) : null}
        <div>
          {entries.map((entry) => (
            <div key={entry.id} className={styles.entry}>
              <div className={styles.entryLine}>
                <span className={styles.entryMain}>
                  <span>{formatMoney(entry.amountCents)}</span>
                  <span className={styles.muted}>
                    {entry.ratePercent === null
                      ? "totals"
                      : `at ${displayRate(entry.ratePercent)}%`}
                  </span>
                  <span className={styles.earned}>+{formatMoney(entry.earnedCents)}</span>
                </span>
                <span className={styles.entryMeta}>
                  <span>{entry.account}</span>
                  <span>{entry.occurredOn}</span>
                </span>
              </div>
              {entry.note ? <span className={styles.note}>{entry.note}</span> : null}
              <details className={styles.entryEdit}>
                <summary>edit</summary>
                <div className={styles.entryEditBody}>
                  <EntryForm
                    kind={entry.kind === "totals" ? "totals" : "deposit"}
                    action={updateEntry}
                    accounts={accounts}
                    submitLabel="save"
                    defaults={{
                      entryId: entry.id,
                      occurredOn: entry.occurredOn,
                      account: entry.account,
                      amount: centsToDecimal(entry.amountCents),
                      rate: entry.ratePercent === null ? "" : displayRate(entry.ratePercent),
                      earned: centsToDecimal(entry.earnedCents),
                      note: entry.note,
                    }}
                  />
                  <form action={deleteEntry} className={goals.formSpaced}>
                    <input type="hidden" name="entryId" value={entry.id} />
                    <button
                      type="submit"
                      className={`${goals.button} ${goals.buttonSmall} ${goals.buttonDanger}`}
                    >
                      delete entry
                    </button>
                  </form>
                </div>
              </details>
            </div>
          ))}
        </div>
      </section>
    </GoalsShell>
  );
}

function Stat({ label, value, earned }: { label: string; value: string; earned?: boolean }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={`${styles.statValue} ${earned ? styles.statEarned : ""}`}>{value}</span>
    </div>
  );
}
