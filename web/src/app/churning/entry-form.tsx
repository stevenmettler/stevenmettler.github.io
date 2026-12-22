"use client";

import { useState } from "react";
import goals from "../goals/goals.module.css";
import styles from "./churning.module.css";
import { earnedCents, formatMoney, parseMoney, parseRate } from "@/lib/churning-math";

type Defaults = {
  entryId?: number;
  occurredOn: string;
  account?: string;
  amount?: string;
  rate?: string;
  earned?: string;
  note?: string | null;
};

/**
 * One form for both kinds of entry, add and edit alike. A deposit shows what
 * it will earn as you type, using the same integer math the server stores, so
 * the preview and the saved figure can never disagree.
 */
export function EntryForm({
  kind,
  action,
  defaults,
  accounts,
  submitLabel,
}: {
  kind: "deposit" | "totals";
  action: (formData: FormData) => Promise<void>;
  defaults: Defaults;
  accounts: string[];
  submitLabel: string;
}) {
  const [amount, setAmount] = useState(defaults.amount ?? "");
  const [rate, setRate] = useState(defaults.rate ?? "");
  const listId = `accounts-${kind}-${defaults.entryId ?? "new"}`;

  const amountCents = parseMoney(amount);
  const parsedRate = parseRate(rate);
  const preview =
    amountCents !== null && parsedRate !== null
      ? `${formatMoney(amountCents)} at ${parsedRate}% earns ${formatMoney(earnedCents(amountCents, parsedRate))}`
      : null;

  return (
    <form action={action} className={goals.form}>
      <input type="hidden" name="kind" value={kind} />
      {defaults.entryId ? (
        <input type="hidden" name="entryId" value={defaults.entryId} />
      ) : null}
      <label className={goals.field}>
        date
        <input type="date" name="occurredOn" defaultValue={defaults.occurredOn} required />
      </label>
      <label className={`${goals.field} ${goals.fieldWide}`}>
        account
        <input
          type="text"
          name="account"
          list={listId}
          defaultValue={defaults.account}
          placeholder="chase checking"
          maxLength={80}
          required
        />
        <datalist id={listId}>
          {accounts.map((account) => (
            <option key={account} value={account} />
          ))}
        </datalist>
      </label>
      <label className={goals.field}>
        {kind === "totals" ? "total deposited $" : "deposited $"}
        <input
          type="text"
          name="amount"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="5000"
          required
          size={10}
        />
      </label>
      {kind === "deposit" ? (
        <label className={goals.field}>
          rate %
          <input
            type="text"
            name="rate"
            inputMode="decimal"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            placeholder="2.3"
            required
            size={6}
          />
        </label>
      ) : (
        <label className={goals.field}>
          total earned $
          <input
            type="text"
            name="earned"
            inputMode="decimal"
            defaultValue={defaults.earned}
            placeholder="115"
            required
            size={10}
          />
        </label>
      )}
      <label className={`${goals.field} ${goals.fieldWide}`}>
        note
        <input
          type="text"
          name="note"
          defaultValue={defaults.note ?? ""}
          placeholder="optional"
          maxLength={280}
        />
      </label>
      <button type="submit" className={goals.button}>
        {submitLabel}
      </button>
      {kind === "deposit" ? (
        <p className={styles.preview} aria-live="polite">
          {preview ?? " "}
        </p>
      ) : null}
    </form>
  );
}
