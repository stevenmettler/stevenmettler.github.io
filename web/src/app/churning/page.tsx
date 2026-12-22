import { Geist } from "next/font/google";
import Link from "next/link";
import {
  addTransaction,
  createAccount,
  deleteAccount,
  deleteTransaction,
  setBankBalance,
  setMerchantRate,
  updateAccount,
  updateTransaction,
} from "./actions";
import { ImportBox } from "./import-box";
import s from "./points.module.css";
import { todayInZone } from "@/lib/goal-progress";
import { formatDay } from "@/lib/points/format";
import { centsToDecimal, displayRate, formatMoney, formatPoints } from "@/lib/points/money";
import { getAllAccountData, type AccountData } from "@/lib/points/queries";
import type { PointsTransaction } from "@/db/schema";

const geist = Geist({ subsets: ["latin"] });

export const dynamic = "force-dynamic";
export const metadata = { title: "Points Tracker", robots: { index: false } };

type Search = {
  account?: string;
  filter?: string;
  error?: string;
  done?: string;
  added?: string;
  updated?: string;
  same?: string;
};

export default async function PointsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const all = await getAllAccountData();
  const today = todayInZone();
  const selected =
    all.find((data) => String(data.account.id) === params.account) ?? all[0] ?? null;

  return (
    <div className={`${s.app} ${geist.className}`}>
      <header className={s.topbar}>
        <div className={s.topbarInner}>
          <div className={s.brand}>
            <span className={s.brandMark} aria-hidden>
              ◆
            </span>
            <span className={s.brandName}>Points Tracker</span>
            <span className={s.privateTag}>Private · only you</span>
          </div>
          <nav className={s.topnav}>
            {all.length > 0 ? (
              <a className={s.buttonSecondary} href="/churning/export" download>
                <DownloadIcon /> Export to Excel
              </a>
            ) : null}
            <Link className={s.topLink} href="/">
              stevenmettler.com
            </Link>
          </nav>
        </div>
      </header>

      <main className={s.main}>
        <Flash params={params} />

        {selected === null ? (
          <Onboarding />
        ) : (
          <>
            <AccountTabs all={all} selectedId={selected.account.id} />
            {all.length > 1 ? <Household all={all} /> : null}
            <AccountView data={selected} today={today} filter={params.filter} />
          </>
        )}
      </main>
    </div>
  );
}

// --- Top-level pieces ----------------------------------------------------

function Flash({ params }: { params: Search }) {
  if (params.error) {
    return (
      <div className={s.flashError} role="alert">
        <strong>Couldn&apos;t save that.</strong> {params.error}
      </div>
    );
  }
  const messages: Record<string, string> = {
    account: "Account created. Paste its transactions below to get started.",
    saved: "Saved.",
    deleted: "Account deleted.",
    balance: "Bank balance updated.",
    added: "Transaction added.",
    removed: "Transaction deleted.",
    rate: "Earning rate updated. Pending points were re-estimated.",
  };
  const message =
    params.done === "import"
      ? `Import done: ${params.added ?? 0} added, ${params.updated ?? 0} updated with posted points, ${params.same ?? 0} already tracked.`
      : params.done
        ? messages[params.done]
        : undefined;
  if (!message) return null;
  return (
    <div className={s.flashSuccess} role="status">
      <CheckIcon /> {message}
    </div>
  );
}

function Onboarding() {
  return (
    <section className={`${s.card} ${s.onboarding}`}>
      <h1 className={s.onboardingTitle}>Track your card points</h1>
      <p className={s.onboardingText}>
        Create an account for each card you&apos;re tracking. You&apos;ll paste transactions straight
        from the bank&apos;s website, and the tracker works out posted, pending and total points.
      </p>
      <NewAccountForm />
    </section>
  );
}

function NewAccountForm() {
  return (
    <form action={createAccount} className={s.inlineForm}>
      <label className={s.field}>
        <span className={s.label}>Account name</span>
        <input className={s.input} name="name" placeholder="Steven's card" maxLength={60} required />
      </label>
      <label className={s.field}>
        <span className={s.label}>Usual points per $1</span>
        <input className={`${s.input} ${s.inputShort}`} name="defaultRate" defaultValue="2.3" inputMode="decimal" required />
      </label>
      <button type="submit" className={s.buttonPrimary}>
        Create account
      </button>
    </form>
  );
}

function AccountTabs({ all, selectedId }: { all: AccountData[]; selectedId: number }) {
  return (
    <div className={s.tabsRow}>
      <nav className={s.tabs} aria-label="Accounts">
        {all.map(({ account, summary }) => {
          const active = account.id === selectedId;
          return (
            <Link
              key={account.id}
              href={`/churning?account=${account.id}`}
              className={`${s.tab} ${active ? s.tabActive : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <span className={s.tabName}>{account.name}</span>
              <span className={s.tabPoints}>{formatPoints(summary.projectedPoints)} pts</span>
            </Link>
          );
        })}
      </nav>
      <details className={s.newAccount}>
        <summary className={s.buttonGhost}>+ Add account</summary>
        <div className={s.newAccountPanel}>
          <p className={s.panelTitle}>New account</p>
          <NewAccountForm />
        </div>
      </details>
    </div>
  );
}

function Household({ all }: { all: AccountData[] }) {
  const total = (pick: (d: AccountData) => number) => all.reduce((sum, d) => sum + pick(d), 0);
  return (
    <p className={s.household}>
      <span className={s.householdLabel}>All accounts combined</span>
      <span>
        <b className={s.textPosted}>{formatPoints(total((d) => d.summary.postedPoints))}</b> posted
      </span>
      <span>
        <b className={s.textPending}>{formatPoints(total((d) => d.summary.pendingPoints))}</b> pending
      </span>
      <span>
        <b className={s.textProjected}>{formatPoints(total((d) => d.summary.projectedPoints))}</b> total
      </span>
    </p>
  );
}

// --- One account ---------------------------------------------------------

function AccountView({ data, today, filter }: { data: AccountData; today: string; filter?: string }) {
  const { account, summary, transactions } = data;
  const postedShare = summary.projectedPoints
    ? (summary.postedPoints / summary.projectedPoints) * 100
    : 0;
  const merchants = summary.merchants.map((m) => m.merchant);

  return (
    <>
      <section className={s.kpis} aria-label={`${account.name} totals`}>
        <Kpi
          tone="posted"
          label="Points you have"
          value={formatPoints(summary.postedPoints)}
          detail={`${summary.postedCount} posted transaction${summary.postedCount === 1 ? "" : "s"} · ${formatMoney(summary.postedCents, { whole: true })} spent`}
        />
        <Kpi
          tone="pending"
          label="Points on the way"
          value={`${summary.pendingPoints ? "≈ " : ""}${formatPoints(summary.pendingPoints)}`}
          detail={`${summary.pendingCount} pending transaction${summary.pendingCount === 1 ? "" : "s"} · ${formatMoney(summary.pendingCents, { whole: true })} spent`}
        />
        <Kpi
          tone="projected"
          label="Total once everything posts"
          value={formatPoints(summary.projectedPoints)}
          detail={`Worth about ${formatMoney(summary.projectedPoints, { whole: true })} at 1¢ per point`}
        />
      </section>

      {summary.projectedPoints > 0 ? (
        <div className={s.meter} aria-hidden>
          <div className={s.meterPosted} style={{ width: `${postedShare}%` }} />
          <div className={s.meterPending} style={{ width: `${100 - postedShare}%` }} />
        </div>
      ) : null}

      <BankCheck data={data} />

      <section className={s.card}>
        <CardHeader
          title="Add transactions"
          subtitle="Paste from your card's website. Re-paste anytime: pending points fill in as they post."
        />
        <ImportBox
          accountId={account.id}
          accountName={account.name}
          today={today}
          existing={transactions.map((tx) => ({
            id: tx.id,
            occurredOn: tx.occurredOn,
            merchant: tx.merchant,
            amountCents: tx.amountCents,
            points: tx.points,
          }))}
        />
        <details className={s.disclosure}>
          <summary>Or add one transaction by hand</summary>
          <TransactionForm accountId={account.id} merchants={merchants} today={today} />
        </details>
      </section>

      {summary.merchants.length > 0 ? (
        <section className={s.card}>
          <CardHeader
            title="Earning rates"
            subtitle="Points per $1 at each merchant. Pending points are estimated from these."
          />
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Merchant</th>
                  <th className={s.right}>Spent</th>
                  <th className={s.right}>Points</th>
                  <th>Rate (points per $1)</th>
                </tr>
              </thead>
              <tbody>
                {summary.merchants.map((m) => (
                  <tr key={m.merchant}>
                    <td>
                      <span className={s.strong}>{m.merchant}</span>
                      <span className={s.subtle}>
                        {m.postedCount} posted · {m.pendingCount} pending
                      </span>
                    </td>
                    <td className={s.right}>{formatMoney(m.postedCents + m.pendingCents, { whole: true })}</td>
                    <td className={s.right}>
                      <span className={s.textPosted}>{formatPoints(m.postedPoints)}</span>
                      {m.pendingPoints ? (
                        <span className={s.subtle}>+ ≈{formatPoints(m.pendingPoints)} pending</span>
                      ) : null}
                    </td>
                    <td>
                      <form action={setMerchantRate} className={s.rateForm}>
                        <input type="hidden" name="accountId" value={account.id} />
                        <input type="hidden" name="merchant" value={m.merchant} />
                        <input
                          className={`${s.input} ${s.inputRate}`}
                          name="rate"
                          defaultValue={displayRate(m.rate)}
                          inputMode="decimal"
                          aria-label={`Points per dollar at ${m.merchant}`}
                        />
                        <button type="submit" className={s.buttonSmall}>
                          Save
                        </button>
                        {m.rateSource === "custom" ? (
                          <button type="submit" name="reset" value="1" className={s.linkButton}>
                            Reset to auto
                          </button>
                        ) : null}
                      </form>
                      <span className={s.subtle}>{rateSourceText(m.rateSource, m.measuredRate)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <TransactionsCard data={data} today={today} filter={filter} merchants={merchants} />

      <section className={s.card}>
        <details className={s.disclosureFlat}>
          <summary>Account settings</summary>
          <form action={updateAccount} className={s.inlineForm}>
            <input type="hidden" name="accountId" value={account.id} />
            <label className={s.field}>
              <span className={s.label}>Account name</span>
              <input className={s.input} name="name" defaultValue={account.name} maxLength={60} required />
            </label>
            <label className={s.field}>
              <span className={s.label}>Default points per $1</span>
              <input
                className={`${s.input} ${s.inputShort}`}
                name="defaultRate"
                defaultValue={displayRate(account.defaultRate)}
                inputMode="decimal"
                required
              />
            </label>
            <button type="submit" className={s.buttonSecondary}>
              Save changes
            </button>
          </form>
          <p className={s.help}>
            The default rate is only used for pending charges at a merchant this account hasn&apos;t earned
            points at yet.
          </p>
          <form action={deleteAccount} className={s.dangerZone}>
            <input type="hidden" name="accountId" value={account.id} />
            <label className={s.checkboxLabel}>
              <input type="checkbox" name="confirm" required />
              Delete &ldquo;{account.name}&rdquo; and its {transactions.length} transaction
              {transactions.length === 1 ? "" : "s"}. This can&apos;t be undone.
            </label>
            <button type="submit" className={s.buttonDanger}>
              Delete account
            </button>
          </form>
        </details>
      </section>
    </>
  );
}

function rateSourceText(source: string, measured: string | null): string {
  if (source === "custom") {
    return measured ? `Set by you (posted charges earned ${displayRate(measured)})` : "Set by you";
  }
  if (source === "posted") return "Auto: what posted charges actually earned";
  return "Auto: account default (no posted charges yet)";
}

function Kpi({
  tone,
  label,
  value,
  detail,
}: {
  tone: "posted" | "pending" | "projected";
  label: string;
  value: string;
  detail: string;
}) {
  const toneClass = { posted: s.kpiPosted, pending: s.kpiPending, projected: s.kpiProjected }[tone];
  return (
    <div className={`${s.kpi} ${toneClass}`}>
      <span className={s.kpiLabel}>
        <span className={s.kpiDot} aria-hidden />
        {label}
      </span>
      <span className={s.kpiValue}>{value}</span>
      <span className={s.kpiDetail}>{detail}</span>
    </div>
  );
}

function BankCheck({ data }: { data: AccountData }) {
  const { account, summary } = data;
  const balance = account.bankBalance;
  const diff = balance === null ? 0 : balance - summary.postedPoints;

  let tone = s.checkNeutral;
  let icon = <InfoIcon />;
  let message: React.ReactNode = (
    <>
      <strong>Double-check against your bank.</strong>{" "}
      Enter the points balance your card&apos;s
      website shows and the tracker will confirm it adds up.
    </>
  );
  if (balance !== null && diff === 0) {
    tone = s.checkOk;
    icon = <CheckIcon />;
    message = (
      <>
        <strong>Matches your bank.</strong> Posted points add up to exactly {formatPoints(balance)}
        {account.bankBalanceOn ? `, the balance you entered on ${formatDay(account.bankBalanceOn, { weekday: false })}` : ""}.
      </>
    );
  } else if (balance !== null) {
    tone = s.checkWarn;
    icon = <WarnIcon />;
    message = (
      <>
        <strong>
          {formatPoints(Math.abs(diff))} points {diff > 0 ? "missing" : "extra"}.
        </strong>{" "}
        Your bank shows {formatPoints(balance)} but posted transactions here add up to{" "}
        {formatPoints(summary.postedPoints)}.{" "}
        {diff > 0
          ? "A transaction or bonus may not be tracked yet."
          : "Points may have been redeemed, or a transaction was added twice."}
      </>
    );
  }

  return (
    <section className={`${s.check} ${tone}`}>
      <div className={s.checkText}>
        <span className={s.checkIcon}>{icon}</span>
        <p>{message}</p>
      </div>
      <form action={setBankBalance} className={s.checkForm}>
        <input type="hidden" name="accountId" value={account.id} />
        <label className={s.srOnly} htmlFor={`balance-${account.id}`}>
          Points balance shown by the bank
        </label>
        <input
          id={`balance-${account.id}`}
          className={`${s.input} ${s.inputBalance}`}
          name="bankBalance"
          defaultValue={balance === null ? "" : formatPoints(balance)}
          placeholder="Bank balance"
          inputMode="numeric"
        />
        <button type="submit" className={s.buttonSecondary}>
          {balance === null ? "Check" : "Update"}
        </button>
      </form>
    </section>
  );
}

function TransactionsCard({
  data,
  today,
  filter,
  merchants,
}: {
  data: AccountData;
  today: string;
  filter?: string;
  merchants: string[];
}) {
  const { account, transactions, summary } = data;
  const mode = filter === "posted" || filter === "pending" ? filter : "all";
  const shown = transactions.filter((tx) =>
    mode === "all" ? true : mode === "posted" ? tx.points !== null : tx.points === null
  );

  const days = new Map<string, PointsTransaction[]>();
  for (const tx of shown) {
    const list = days.get(tx.occurredOn) ?? [];
    list.push(tx);
    days.set(tx.occurredOn, list);
  }

  const filters: { key: string; label: string; count: number }[] = [
    { key: "all", label: "All", count: transactions.length },
    { key: "posted", label: "Posted", count: summary.postedCount },
    { key: "pending", label: "Pending", count: summary.pendingCount },
  ];

  return (
    <section className={s.card}>
      <div className={s.cardHeaderRow}>
        <CardHeader title="Transactions" subtitle="Newest first. Click a row to edit or delete it." />
        <div className={s.segmented} role="tablist" aria-label="Filter transactions">
          {filters.map((f) => (
            <Link
              key={f.key}
              role="tab"
              aria-selected={mode === f.key}
              href={`/churning?account=${account.id}${f.key === "all" ? "" : `&filter=${f.key}`}`}
              className={`${s.segment} ${mode === f.key ? s.segmentActive : ""}`}
              scroll={false}
            >
              {f.label} <span className={s.segmentCount}>{f.count}</span>
            </Link>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className={s.empty}>
          {transactions.length === 0
            ? "No transactions yet. Paste some from your bank above."
            : `No ${mode} transactions.`}
        </p>
      ) : (
        <div className={s.txList}>
          <div className={s.txHead} aria-hidden>
            <span>Merchant</span>
            <span className={s.right}>Spent</span>
            <span className={s.right}>Points</span>
          </div>
          {[...days].map(([day, rows]) => {
            const spent = rows.reduce((sum, tx) => sum + tx.amountCents, 0);
            return (
              <div key={day} className={s.dayGroup}>
                <div className={s.dayHeader}>
                  <span>{formatDay(day)}</span>
                  <span>
                    {rows.length} transaction{rows.length === 1 ? "" : "s"} · {formatMoney(spent, { whole: true })}
                  </span>
                </div>
                {clusterRows(rows).map((cluster) =>
                  cluster.length === 1 ? (
                    <TransactionRow
                      key={cluster[0].id}
                      tx={cluster[0]}
                      estimate={summary.estimates.get(cluster[0].id)}
                      accountId={account.id}
                      merchants={merchants}
                      today={today}
                    />
                  ) : (
                    <ClusterRow
                      key={cluster[0].id}
                      rows={cluster}
                      estimates={summary.estimates}
                      accountId={account.id}
                      merchants={merchants}
                      today={today}
                    />
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/**
 * Identical charges on the same day (same merchant, amount and points state)
 * collapse into one row, so twelve $5,000 charges read as "x12" instead of
 * twelve lines. Order within the day is preserved by first appearance.
 */
function clusterRows(rows: PointsTransaction[]): PointsTransaction[][] {
  const clusters = new Map<string, PointsTransaction[]>();
  for (const tx of rows) {
    const key = `${tx.merchant}|${tx.amountCents}|${tx.points ?? "pending"}`;
    const list = clusters.get(key) ?? [];
    list.push(tx);
    clusters.set(key, list);
  }
  return [...clusters.values()];
}

function PointsCell({ points, estimate }: { points: number | null; estimate: number }) {
  return points === null ? (
    <span className={s.pendingCell}>
      <span className={s.badgePending}>Pending</span>
      <span className={s.estimate}>≈ {formatPoints(estimate)}</span>
    </span>
  ) : (
    <span className={s.postedCell}>{formatPoints(points)}</span>
  );
}

function TransactionRow({
  tx,
  estimate,
  accountId,
  merchants,
  today,
  nested = false,
}: {
  tx: PointsTransaction;
  estimate?: number;
  accountId: number;
  merchants: string[];
  today: string;
  nested?: boolean;
}) {
  return (
    <details className={`${s.txRow} ${nested ? s.txRowNested : ""}`}>
      <summary className={s.txSummary}>
        <span className={s.txMerchant}>
          <span className={s.strong}>{tx.merchant}</span>
          {tx.category && !nested ? <span className={s.subtle}>{tx.category}</span> : null}
        </span>
        <span className={`${s.right} ${s.num}`}>{formatMoney(tx.amountCents)}</span>
        <span className={`${s.right} ${s.num}`}>
          <PointsCell points={tx.points} estimate={estimate ?? 0} />
        </span>
      </summary>
      <div className={s.txEdit}>
        <TransactionForm accountId={accountId} merchants={merchants} today={today} transaction={tx} />
      </div>
    </details>
  );
}

function ClusterRow({
  rows,
  estimates,
  accountId,
  merchants,
  today,
}: {
  rows: PointsTransaction[];
  estimates: Map<number, number>;
  accountId: number;
  merchants: string[];
  today: string;
}) {
  const first = rows[0];
  const spent = rows.reduce((sum, tx) => sum + tx.amountCents, 0);
  const points =
    first.points === null ? null : rows.reduce((sum, tx) => sum + (tx.points ?? 0), 0);
  const estimate = rows.reduce((sum, tx) => sum + (estimates.get(tx.id) ?? 0), 0);
  return (
    <details className={s.txRow}>
      <summary className={s.txSummary}>
        <span className={s.txMerchant}>
          <span className={s.strong}>
            {first.merchant} <span className={s.countBadge}>×{rows.length}</span>
          </span>
          <span className={s.subtle}>
            {rows.length} × {formatMoney(first.amountCents)}
            {first.points !== null ? ` · ${formatPoints(first.points)} pts each` : ""} · click to see each
          </span>
        </span>
        <span className={`${s.right} ${s.num}`}>{formatMoney(spent)}</span>
        <span className={`${s.right} ${s.num}`}>
          <PointsCell points={points} estimate={estimate} />
        </span>
      </summary>
      <div className={s.clusterBody}>
        {rows.map((tx) => (
          <TransactionRow
            key={tx.id}
            tx={tx}
            estimate={estimates.get(tx.id)}
            accountId={accountId}
            merchants={merchants}
            today={today}
            nested
          />
        ))}
      </div>
    </details>
  );
}

function TransactionForm({
  accountId,
  merchants,
  today,
  transaction,
}: {
  accountId: number;
  merchants: string[];
  today: string;
  transaction?: PointsTransaction;
}) {
  const listId = `merchants-${transaction?.id ?? "new"}`;
  return (
    <form action={transaction ? updateTransaction : addTransaction} className={s.txForm}>
      <input type="hidden" name="accountId" value={accountId} />
      {transaction ? <input type="hidden" name="transactionId" value={transaction.id} /> : null}
      {transaction?.category ? <input type="hidden" name="category" value={transaction.category} /> : null}
      <label className={s.field}>
        <span className={s.label}>Date</span>
        <input className={s.input} type="date" name="occurredOn" defaultValue={transaction?.occurredOn ?? today} required />
      </label>
      <label className={`${s.field} ${s.fieldGrow}`}>
        <span className={s.label}>Merchant</span>
        <input
          className={s.input}
          name="merchant"
          list={listId}
          defaultValue={transaction?.merchant}
          placeholder="Polymarket Clearing"
          maxLength={120}
          required
        />
        <datalist id={listId}>
          {merchants.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <label className={s.field}>
        <span className={s.label}>Spent ($)</span>
        <input
          className={`${s.input} ${s.inputMoney}`}
          name="amount"
          defaultValue={transaction ? centsToDecimal(transaction.amountCents) : ""}
          placeholder="5,000.00"
          inputMode="decimal"
          required
        />
      </label>
      <label className={s.field}>
        <span className={s.label}>Points</span>
        <input
          className={`${s.input} ${s.inputMoney}`}
          name="points"
          defaultValue={transaction?.points ?? ""}
          placeholder="Blank = pending"
          inputMode="numeric"
        />
      </label>
      <div className={s.txFormActions}>
        <button type="submit" className={s.buttonPrimary}>
          {transaction ? "Save" : "Add transaction"}
        </button>
        {transaction ? (
          <button type="submit" formAction={deleteTransaction} formNoValidate className={s.buttonDangerGhost}>
            Delete
          </button>
        ) : null}
      </div>
    </form>
  );
}

function CardHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className={s.cardHeader}>
      <h2 className={s.cardTitle}>{title}</h2>
      {subtitle ? <p className={s.cardSubtitle}>{subtitle}</p> : null}
    </div>
  );
}

// --- Icons (inline so the page has no icon dependency) -------------------

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function WarnIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M8 5v3.5M8 11h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7.13 2.5a1 1 0 011.74 0l5.5 9.5A1 1 0 0113.5 13.5h-11a1 1 0 01-.87-1.5l5.5-9.5z" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 7.25V11M8 5h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M8 2.5v7.5M4.75 7L8 10.25 11.25 7M3 13h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
