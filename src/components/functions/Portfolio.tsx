"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatChange, formatFraction, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import { BASES, type Edited, type Portfolio as Positions, putCash, putHolding, rateSymbols, removeCash, removeHolding, valuePortfolio, type Worth } from "@/lib/portfolio";
import { QUOTE_TABLE, QuotesError, useQuotes } from "./quotes";

const PORTFOLIO = ["portfolio"];
const FIELD = "min-w-0 rounded-sm border border-border bg-panel px-1.5 py-0.5 placeholder:text-muted focus:border-amber focus:outline-none";
const BUTTON = "rounded-sm px-1.5 py-0.5 text-muted hover:bg-border hover:text-foreground";
const NEW_HOLDING = { symbol: "", shares: "", cost: "" };
const NEW_CASH = { currency: "", amount: "" };

/** The portfolio the server keeps, shared by every PORT panel. A change shows once it's saved. */
function usePortfolio() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: PORTFOLIO, queryFn: () => fetchApi<Positions>("/api/portfolio") });
  const save = useMutation({
    mutationFn: (portfolio: Positions) => fetchApi<Positions>("/api/portfolio", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(portfolio) }),
    onSuccess: (saved) => queryClient.setQueryData(PORTFOLIO, saved),
  });
  return { portfolio: data, error, save };
}

/** What you own, valued in one currency on live prices. */
export function Portfolio({ onOpen }: { onOpen: (command: Command) => void }) {
  const { portfolio, error, save } = usePortfolio();
  if (portfolio) return <PortfolioTable portfolio={portfolio} save={save} onOpen={onOpen} />;
  return error ? (
    <p role="alert" className="text-down">
      Couldn&apos;t load your portfolio: {error.message}
    </p>
  ) : (
    <p role="status" className="text-muted">
      Loading your portfolio…
    </p>
  );
}

interface PortfolioTableProps {
  portfolio: Positions;
  save: ReturnType<typeof usePortfolio>["save"];
  onOpen: (command: Command) => void;
}

function PortfolioTable({ portfolio, save, onOpen }: PortfolioTableProps) {
  const { base } = portfolio;
  const symbols = portfolio.holdings.map(({ symbol }) => symbol);
  const prices = useQuotes(symbols);
  const pairs = rateSymbols(portfolio, prices.quotes);
  const rates = useQuotes(pairs);
  // With nothing to ask for, there's nothing to wait for.
  const loading = (symbols.length > 0 && prices.loading) || (pairs.length > 0 && rates.loading);
  const valued = valuePortfolio(portfolio, prices.quotes, rates.quotes, new Date(Math.max(prices.updatedAt, rates.updatedAt)));
  const holdings = valued.holdings.toSorted((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const leftOut = [...valued.holdings.map(({ symbol, missing }) => ({ name: symbol, missing })), ...valued.cash.map(({ currency, missing }) => ({ name: `${currency} cash`, missing }))].filter(({ missing }) => missing);
  const empty = holdings.length === 0 && valued.cash.length === 0;

  // The row being changed, if any: its form says Save rather than Add.
  const [holding, setHolding] = useState<{ typed: typeof NEW_HOLDING; editing?: string }>({ typed: NEW_HOLDING });
  const [cash, setCash] = useState<{ typed: typeof NEW_CASH; editing?: string }>({ typed: NEW_CASH });
  const [invalid, setInvalid] = useState<string | null>(null);
  // What was just removed, and the portfolio with it still in: a stray click shouldn't lose what was typed.
  const [removed, setRemoved] = useState<{ name: string; before: Positions } | null>(null);

  function change(next: Positions, done: () => void) {
    setInvalid(null);
    setRemoved(null);
    save.mutate(next, { onSuccess: done });
  }
  function apply(edited: Edited, done: () => void) {
    if (edited.ok) change(edited.portfolio, done);
    else setInvalid(edited.error);
  }
  const clearHolding = () => setHolding({ typed: NEW_HOLDING });
  const clearCash = () => setCash({ typed: NEW_CASH });
  const problem = invalid ?? (save.error ? `Couldn't save: ${save.error.message}` : null);

  return (
    <div className="@container flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="flex items-baseline gap-1.5">
          <span className="text-muted">Total</span>
          <span className="text-base font-semibold">{loading && valued.total === 0 ? "…" : formatInteger(valued.total)}</span>
          <select aria-label="Currency to value everything in" value={base} disabled={save.isPending} onChange={(e) => change({ ...portfolio, base: e.target.value }, () => {})} className={FIELD}>
            {[...new Set([base, ...BASES])].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </p>
        {!loading && valued.total > 0 && (
          <p>
            <span className="text-muted">Today </span>
            <Move amount={valued.today} />
            {valued.todayPercent !== undefined && <span className={toneOf(valued.today)}> ({formatPercent(valued.todayPercent)})</span>}
          </p>
        )}
      </div>

      <QuotesError error={prices.error ?? rates.error} hasData={prices.hasData} />
      {!loading && leftOut.length > 0 && (
        <p role="status" className="text-amber">
          Not in the total: {leftOut.map(({ name, missing }) => `${name} (${missing})`).join(", ")}.
        </p>
      )}

      {empty ? (
        <p role="status" className="text-muted">
          Nothing here yet. Add what you own below: it&apos;s kept on this PC only.
        </p>
      ) : (
        <table className={QUOTE_TABLE}>
          <thead className="text-xs text-muted">
            <tr className="border-b border-border">
              <th scope="col" className="text-left">
                Holding
              </th>
              <th scope="col">Shares</th>
              <th scope="col" className="hidden @3xl:table-cell">
                Avg cost
              </th>
              <th scope="col" className="hidden @2xl:table-cell">
                Price
              </th>
              <th scope="col">Value</th>
              <th scope="col">Weight</th>
              <th scope="col">Today</th>
              <th scope="col">
                <span className="sr-only">Change or remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((each) => (
              <tr key={each.symbol} onClick={() => onOpen(tickerCommand(each.symbol))} className="cursor-pointer hover:bg-border">
                <td className="text-left">
                  {/* Tells screen readers the row opens something; the click bubbles up to the row. */}
                  <button type="button" title={each.quote?.name} className="font-semibold text-amber focus-visible:outline focus-visible:outline-amber">
                    {each.symbol}
                  </button>
                </td>
                <td>{formatShares(each.shares)}</td>
                <td className="hidden text-muted @3xl:table-cell">{each.cost === undefined ? "—" : formatPrice(each.cost)}</td>
                <td className="hidden @2xl:table-cell">
                  {each.quote ? formatPrice(each.quote.price) : "—"} <span className="text-xs text-muted">{each.quote?.currency}</span>
                </td>
                <WorthCells worth={each} loading={loading} />
                <RowButtons
                  name={each.symbol}
                  onEdit={() => setHolding({ typed: { symbol: each.symbol, shares: String(each.shares), cost: each.cost === undefined ? "" : String(each.cost) }, editing: each.symbol })}
                  onRemove={() =>
                    change(removeHolding(portfolio, each.symbol), () => {
                      clearHolding();
                      setRemoved({ name: each.symbol, before: portfolio });
                    })
                  }
                />
              </tr>
            ))}
            {valued.cash.map((each) => (
              <tr key={each.currency}>
                <td className="text-left">{each.currency} cash</td>
                <td>{formatPrice(each.amount, 2)}</td>
                <td className="hidden @3xl:table-cell" />
                <td className="hidden @2xl:table-cell" />
                <WorthCells worth={each} loading={loading} />
                <RowButtons
                  name={`${each.currency} cash`}
                  onEdit={() => setCash({ typed: { currency: each.currency, amount: String(each.amount) }, editing: each.currency })}
                  onRemove={() =>
                    change(removeCash(portfolio, each.currency), () => {
                      clearCash();
                      setRemoved({ name: `${each.currency} cash`, before: portfolio });
                    })
                  }
                />
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {removed && (
        <p role="status">
          Removed {removed.name}.
          <button type="button" disabled={save.isPending} onClick={() => change(removed.before, () => {})} className={`${BUTTON} ml-1 text-amber`}>
            Undo
          </button>
        </p>
      )}
      <EditForm label="Holding" editing={holding.editing} busy={save.isPending} onCancel={clearHolding} onSubmit={(done) =>
          apply(putHolding(portfolio, holding.typed, holding.editing), () => {
            clearHolding();
            done();
          })
        }>
        <Field label="Symbol" placeholder="Symbol" width="w-28" value={holding.typed.symbol} onChange={(symbol) => setHolding({ ...holding, typed: { ...holding.typed, symbol } })} />
        <Field label="Number of shares" placeholder="Shares" width="w-24" value={holding.typed.shares} onChange={(shares) => setHolding({ ...holding, typed: { ...holding.typed, shares } })} />
        <Field label="Average cost of a share, in its own currency (optional)" placeholder="Avg cost (optional)" width="w-40" value={holding.typed.cost} onChange={(cost) => setHolding({ ...holding, typed: { ...holding.typed, cost } })} />
      </EditForm>
      <EditForm label="Cash" editing={cash.editing} busy={save.isPending} onCancel={clearCash} onSubmit={(done) =>
          apply(putCash(portfolio, cash.typed, cash.editing), () => {
            clearCash();
            done();
          })
        }>
        <Field label="Currency" placeholder="SEK" width="w-28" value={cash.typed.currency} onChange={(currency) => setCash({ ...cash, typed: { ...cash.typed, currency } })} />
        <Field label="Amount of cash" placeholder="Amount" width="w-24" value={cash.typed.amount} onChange={(amount) => setCash({ ...cash, typed: { ...cash.typed, amount } })} />
      </EditForm>
      {problem && (
        <p role="alert" className="text-down">
          {problem}
        </p>
      )}

      {!empty && <p className="text-xs text-muted">Today counts moves in share prices and exchange rates since yesterday. A market that hasn&apos;t opened yet today counts as no move.</p>}
    </div>
  );
}

const shares = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
const formatShares = (value: number) => shares.format(value);

const toneOf = (amount: number) => (amount > 0 ? "text-up" : amount < 0 ? "text-down" : "text-muted");

function Move({ amount }: { amount: number }) {
  const rounded = Math.round(amount);
  return (
    <span className={toneOf(rounded)}>
      {rounded > 0 ? "▲ " : rounded < 0 ? "▼ " : ""}
      {formatChange(rounded, 0)}
    </span>
  );
}

/** The Value, Weight and Today cells of a row. */
function WorthCells({ worth: { value, weight, today, missing }, loading }: { worth: Worth; loading: boolean }) {
  if (value === undefined) {
    return (
      <>
        <td className="text-muted">{loading ? "…" : missing}</td>
        <td className="text-muted">—</td>
        <td className="text-muted">—</td>
      </>
    );
  }
  return (
    <>
      <td>{formatInteger(value)}</td>
      <td>{weight === undefined ? "—" : formatFraction(weight)}</td>
      <td>{today === undefined ? "—" : <Move amount={today} />}</td>
    </>
  );
}

function RowButtons({ name, onEdit, onRemove }: { name: string; onEdit: () => void; onRemove: () => void }) {
  return (
    <td className="w-px">
      <button
        type="button"
        onClick={(e) => {
          // The row's own click opens the holding.
          e.stopPropagation();
          onEdit();
        }}
        aria-label={`Edit ${name}`}
        className="rounded-sm border border-border px-1 text-xs text-muted hover:border-amber hover:text-amber focus-visible:outline focus-visible:outline-amber"
      >
        Edit
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        aria-label={`Remove ${name}`}
        title={`Remove ${name}`}
        className="rounded-sm px-1 text-muted hover:bg-border hover:text-down"
      >
        ×
      </button>
    </td>
  );
}

interface EditFormProps {
  label: string;
  /** The row being changed, or undefined when adding one. */
  editing?: string;
  busy: boolean;
  /** Call `done` once it's saved: the first field takes the focus, ready for the next one. */
  onSubmit: (done: () => void) => void;
  onCancel: () => void;
  children: ReactNode;
}

function EditForm({ label, editing, busy, onSubmit, onCancel, children }: EditFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const focus = (field: number) => form.current?.querySelectorAll("input")[field]?.focus();
  // Edit on a row far up a long list brings the form into view, on the number to change.
  useEffect(() => {
    if (editing) focus(1);
  }, [editing]);
  return (
    <form
      ref={form}
      aria-label={editing ? `Change ${editing}` : `Add ${label.toLowerCase()}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(() => focus(0));
      }}
      className="flex flex-wrap items-center gap-1.5"
    >
      <span className="w-14 text-muted">{label}</span>
      {children}
      <button type="submit" disabled={busy} className={BUTTON}>
        {editing ? "Save" : "Add"}
      </button>
      {editing && (
        <button type="button" onClick={onCancel} className={BUTTON}>
          Cancel
        </button>
      )}
    </form>
  );
}

function Field({ label, placeholder, width, value, onChange }: { label: string; placeholder: string; width: string; value: string; onChange: (value: string) => void }) {
  return <input value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} title={label} placeholder={placeholder} autoComplete="off" spellCheck={false} className={`${width} ${FIELD}`} />;
}
