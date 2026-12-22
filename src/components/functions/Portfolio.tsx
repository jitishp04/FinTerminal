"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { localDate } from "@/lib/changes";
import { type Command, tickerCommand } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatChange, formatFraction, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import { PORTFOLIO_TABS } from "@/lib/pages";
import { BASES, type Edited, type Gain, type Portfolio as Positions, putCash, putHolding, rateSymbols, removeCash, removeHolding, type ValuedPortfolio, valuePortfolio, type Worth } from "@/lib/portfolio";
import type { TypedRules } from "@/lib/targets";
import { CommandLink } from "../PageLink";
import { PortfolioExposure } from "./PortfolioExposure";
import { ImportButton, type PickedFile, PortfolioImport } from "./PortfolioImport";
import { BUTTON, FIELD, formatShares, holdingLabel } from "./portfolioLook";
import { PortfolioMoney } from "./PortfolioMoney";
import { PortfolioReturn } from "./PortfolioReturn";
import { PortfolioRisk } from "./PortfolioRisk";
import { PortfolioTargets } from "./PortfolioTargets";
import { QUOTE_TABLE, QuotesError, useQuotes } from "./quotes";

const PORTFOLIO = ["portfolio"];
const NEW_HOLDING = { symbol: "", shares: "", cost: "", paid: "", price: "" };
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

/** What you own, valued in one currency on live prices. `view` is the tab: "RISK", or none for the holdings. */
export function Portfolio({ view, onOpen }: { view?: string; onOpen: (command: Command) => void }) {
  const { portfolio, error, save } = usePortfolio();
  if (portfolio) return <PortfolioPanel view={view} portfolio={portfolio} save={save} onOpen={onOpen} />;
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

interface PanelProps {
  portfolio: Positions;
  save: ReturnType<typeof usePortfolio>["save"];
  onOpen: (command: Command) => void;
}

/** The totals, on live prices, over whichever view is open. */
function PortfolioPanel({ view, portfolio, save, onOpen }: PanelProps & { view?: string }) {
  const { base } = portfolio;
  const [typedRules, setTypedRules] = useState<TypedRules | null>(null);
  const [money, setMoney] = useState("");
  const symbols = portfolio.holdings.map(({ symbol }) => symbol);
  const prices = useQuotes(symbols);
  const pairs = rateSymbols(portfolio, prices.quotes);
  const rates = useQuotes(pairs);
  // With nothing to ask for, there's nothing to wait for.
  const loading = (symbols.length > 0 && prices.loading) || (pairs.length > 0 && rates.loading);
  const valued = valuePortfolio(portfolio, prices.quotes, rates.quotes, new Date(Math.max(prices.updatedAt, rates.updatedAt)));
  const leftOut = [...valued.holdings.map(({ symbol, missing }) => ({ name: symbol, missing })), ...valued.cash.map(({ currency, missing }) => ({ name: `${currency} cash`, missing }))].filter(({ missing }) => missing);
  const empty = valued.holdings.length === 0 && valued.cash.length === 0;
  const names = new Map(valued.holdings.map(({ symbol, quote, own }) => [symbol, holdingLabel(symbol, quote?.name ?? own?.name)]));
  const label = (symbol: string) => names.get(symbol) ?? symbol;

  return (
    <div className="@container flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="flex items-baseline gap-1.5">
          <span className="text-muted">Total</span>
          <span className="text-base font-semibold">{loading && valued.total === 0 ? "…" : formatInteger(valued.total)}</span>
          <select aria-label="Currency to value everything in" value={base} disabled={save.isPending} onChange={(e) => save.mutate({ ...portfolio, base: e.target.value })} className={FIELD}>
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
        {!loading && valued.gain && (
          <p>
            <span className="text-muted">Gain </span>
            <Move amount={valued.gain.total} />
            <span className={toneOf(valued.gain.total)}> ({formatPercent(valued.gain.percent)})</span>
          </p>
        )}
      </div>
      {!loading && valued.gain && <GainParts {...valued.gain} />}

      <QuotesError error={prices.error ?? rates.error} hasData={prices.hasData} />
      {!loading && leftOut.length > 0 && (
        <p role="status" className="text-warn">
          Not in the total: {leftOut.map(({ name, missing }) => `${name} (${missing})`).join(", ")}.
        </p>
      )}
      {save.error && (
        <p role="alert" className="text-down">
          Couldn&apos;t save: {save.error.message}
        </p>
      )}
      {!empty && (
        <nav aria-label="Portfolio" className="flex flex-wrap gap-1">
          {PORTFOLIO_TABS.map(({ title, fn, arg }) => (
            <CommandLink
              key={title}
              command={{ fn, args: arg ? [arg] : [] }}
              onOpen={onOpen}
              aria-current={arg === view ? "page" : undefined}
              className={`rounded-sm px-1.5 py-0.5 ${arg === view ? "bg-selected text-on-selected" : "text-muted hover:bg-hover hover:text-foreground"}`}
            >
              {title}
            </CommandLink>
          ))}
        </nav>
      )}
      {empty || view === undefined ? (
        <Holdings portfolio={portfolio} valued={valued} loading={loading} save={save} label={label} onOpen={onOpen} />
      ) : loading ? (
        <p role="status" className="text-muted">
          Loading prices…
        </p>
      ) : view === "EXPOSURE" ? (
        <PortfolioExposure valued={valued} label={label} />
      ) : view === "RISK" ? (
        <PortfolioRisk valued={valued} base={base} label={label} />
      ) : view === "RETURN" ? (
        <PortfolioReturn portfolio={portfolio} label={label} />
      ) : view === "MONEY" ? (
        <PortfolioMoney portfolio={portfolio} valued={valued} label={label} typed={money} onType={setMoney} />
      ) : (
        <PortfolioTargets
          portfolio={portfolio}
          valued={valued}
          label={label}
          typed={typedRules}
          onType={setTypedRules}
          busy={save.isPending}
          onSave={(next) => save.mutate(next, { onSuccess: () => setTypedRules(null) })}
        />
      )}
    </div>
  );
}

interface HoldingsProps extends PanelProps {
  valued: ValuedPortfolio;
  loading: boolean;
  label: (symbol: string) => string;
}

/** Each holding and what it's worth, and the forms to change them. */
function Holdings({ portfolio, valued, loading, save, label, onOpen }: HoldingsProps) {
  const { base } = portfolio;
  const holdings = valued.holdings.toSorted((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const noGain = holdings.filter(({ needs, gain }) => needs && !gain);
  const notSplit = holdings.filter(({ needs, gain }) => needs && gain);
  const empty = holdings.length === 0 && valued.cash.length === 0;

  // The row being changed, if any: its form says Save rather than Add.
  const [holding, setHolding] = useState<{ typed: typeof NEW_HOLDING; editing?: string }>({ typed: NEW_HOLDING });
  const [cash, setCash] = useState<{ typed: typeof NEW_CASH; editing?: string }>({ typed: NEW_CASH });
  const [invalid, setInvalid] = useState<string | null>(null);
  // What was just removed or imported, and the portfolio before that: a stray click shouldn't lose what was typed.
  const [undo, setUndo] = useState<{ done: string; before: Positions } | null>(null);
  const [file, setFile] = useState<PickedFile | null>(null);

  function change(next: Positions, done: () => void) {
    setInvalid(null);
    setUndo(null);
    save.mutate(next, { onSuccess: done });
  }
  function apply(edited: Edited, done: () => void) {
    if (edited.ok) change(edited.portfolio, done);
    else setInvalid(edited.error);
  }
  const clearHolding = () => setHolding({ typed: NEW_HOLDING });
  const clearCash = () => setCash({ typed: NEW_CASH });
  const edited = valued.holdings.find(({ symbol }) => symbol === holding.editing);

  if (file) {
    return (
      <PortfolioImport
        portfolio={portfolio}
        file={file}
        busy={save.isPending}
        onCancel={() => setFile(null)}
        onSave={(next, count) =>
          change(next, () => {
            setFile(null);
            clearHolding();
            setUndo({ done: `Saved ${count} holdings from ${file.name}`, before: portfolio });
          })
        }
      />
    );
  }

  return (
    <>
      {!loading &&
        holdings.flatMap(({ symbol, oddRate }) =>
          oddRate ? (
            <p key={symbol} role="status" className="text-warn">
              Check {symbol}&apos;s average costs: they make {oddRate.pair} {formatPrice(oddRate.bought, 2)} when you bought, and it&apos;s {formatPrice(oddRate.now, 2)} now.
            </p>
          ) : (
            []
          ),
        )}

      {empty ? (
        <p role="status" className="text-muted">
          Nothing here yet. Import your broker&apos;s file, or add what you own below: it&apos;s kept on this PC only.
        </p>
      ) : (
        <table className={QUOTE_TABLE}>
          <thead className="text-xs text-muted">
            <tr className="border-b border-border">
              <th scope="col" className="text-left">
                Holding
              </th>
              <th scope="col" className="hidden @lg:table-cell">
                Shares
              </th>
              <th scope="col" className="hidden @5xl:table-cell">
                Avg cost
              </th>
              <th scope="col" className="hidden @2xl:table-cell">
                Price
              </th>
              <th scope="col">Value</th>
              <th scope="col">Weight</th>
              <th scope="col" className="hidden @lg:table-cell">
                Today
              </th>
              <th scope="col" className="hidden @2xl:table-cell">
                Gain
              </th>
              <th scope="col">Gain %</th>
              <th scope="col" className="hidden @4xl:table-cell">
                From price
              </th>
              <th scope="col" className="hidden @4xl:table-cell">
                From currency
              </th>
              <th scope="col">
                <span className="sr-only">Change or remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((each) => (
              <tr key={each.symbol} onClick={() => onOpen(tickerCommand(each.symbol))} className="cursor-pointer hover:bg-hover">
                <td className="text-left">
                  {/* A link, so it can open in a new tab too; the rest of the row opens it as well. */}
                  <CommandLink
                    command={tickerCommand(each.symbol)}
                    onOpen={onOpen}
                    title={[each.symbol, each.quote?.name ?? each.own?.name].filter(Boolean).join(": ")}
                    className="max-w-24 truncate align-bottom font-semibold focus-visible:outline focus-visible:outline-accent @2xl:max-w-32 @7xl:max-w-64"
                  >
                    {label(each.symbol)}
                  </CommandLink>
                </td>
                <td className="hidden @lg:table-cell">{formatShares(each.shares)}</td>
                <td className="hidden text-muted @5xl:table-cell">{each.cost === undefined ? "—" : formatPrice(each.cost)}</td>
                <td className="hidden @2xl:table-cell">
                  {each.quote || each.own ? formatPrice((each.quote ?? each.own!).price) : "—"} <span className="text-xs text-muted">{(each.quote ?? each.own)?.currency}</span>
                </td>
                <WorthCells worth={each} loading={loading} />
                <GainCells gain={each.gain} />
                <RowButtons
                  name={each.symbol}
                  onEdit={() =>
                    setHolding({
                      typed: { symbol: each.symbol, shares: String(each.shares), cost: String(each.cost ?? ""), paid: each.paid?.currency === base ? String(each.paid.cost) : "", price: String(each.own?.price ?? "") },
                      editing: each.symbol,
                    })
                  }
                  onRemove={() =>
                    change(removeHolding(portfolio, each.symbol), () => {
                      clearHolding();
                      setUndo({ done: `Removed ${each.symbol}`, before: portfolio });
                    })
                  }
                />
              </tr>
            ))}
            {valued.cash.map((each) => (
              <tr key={each.currency}>
                <td className="text-left">{each.currency} cash</td>
                <td className="hidden @lg:table-cell">{formatPrice(each.amount, 2)}</td>
                <td className="hidden @5xl:table-cell" />
                <td className="hidden @2xl:table-cell" />
                <WorthCells worth={each} loading={loading} />
                <GainCells />
                <RowButtons
                  name={`${each.currency} cash`}
                  onEdit={() => setCash({ typed: { currency: each.currency, amount: String(each.amount) }, editing: each.currency })}
                  onRemove={() =>
                    change(removeCash(portfolio, each.currency), () => {
                      clearCash();
                      setUndo({ done: `Removed ${each.currency} cash`, before: portfolio });
                    })
                  }
                />
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {undo && (
        <p role="status">
          {undo.done}.
          <button type="button" disabled={save.isPending} onClick={() => change(undo.before, () => {})} className={`${BUTTON} ml-1 text-link!`}>
            Undo
          </button>
        </p>
      )}
      <EditForm label="Holding" editing={holding.editing} busy={save.isPending} onCancel={clearHolding} onSubmit={(done) =>
          apply(putHolding(portfolio, holding.typed, localDate(new Date()), holding.editing), () => {
            clearHolding();
            done();
          })
        }>
        <Field label="Symbol" placeholder="KO" width="w-28" value={holding.typed.symbol} onChange={(symbol) => setHolding({ ...holding, typed: { ...holding.typed, symbol } })} />
        <Field label="Shares" placeholder="10" width="w-24" value={holding.typed.shares} onChange={(shares) => setHolding({ ...holding, typed: { ...holding.typed, shares } })} />
        <Field label="Avg cost" placeholder="optional" width="w-24" value={holding.typed.cost} onChange={(cost) => setHolding({ ...holding, typed: { ...holding.typed, cost } })} />
        <Field label={`Avg cost, ${base}`} placeholder="optional" width="w-28" value={holding.typed.paid} onChange={(paid) => setHolding({ ...holding, typed: { ...holding.typed, paid } })} />
        {!loading && edited && !edited.quote && (
          <Field label={`Price, ${edited.own?.currency ?? base}`} placeholder="Yahoo has none" width="w-32" value={holding.typed.price} onChange={(price) => setHolding({ ...holding, typed: { ...holding.typed, price } })} />
        )}
      </EditForm>
      <EditForm label="Cash" editing={cash.editing} busy={save.isPending} onCancel={clearCash} onSubmit={(done) =>
          apply(putCash(portfolio, cash.typed, cash.editing), () => {
            clearCash();
            done();
          })
        }>
        <Field label="Currency" placeholder="SEK" width="w-28" value={cash.typed.currency} onChange={(currency) => setCash({ ...cash, typed: { ...cash.typed, currency } })} />
        <Field label="Amount" placeholder="1000" width="w-24" value={cash.typed.amount} onChange={(amount) => setCash({ ...cash, typed: { ...cash.typed, amount } })} />
      </EditForm>
      <div>
        <ImportButton
          onRead={(picked) => {
            setInvalid(null);
            setUndo(null);
            setFile(picked);
          }}
          onError={setInvalid}
        />
      </div>
      {invalid && (
        <p role="alert" className="text-down">
          {invalid}
        </p>
      )}

      {!empty && (
        <div className="flex flex-col gap-1 text-xs text-muted">
          {!loading && noGain.length > 0 && (
            <p>
              {valued.gain ? "Not in the gain" : "To see gains, edit in an average cost"}: {costsNeeded(noGain)}.
            </p>
          )}
          {!loading && notSplit.length > 0 && <p>To split the gain into price and currency, edit in an average cost: {costsNeeded(notSplit)}.</p>}
          {!loading &&
            holdings.flatMap(({ symbol, quote, own }) =>
              quote || !own ? (
                []
              ) : (
                <p key={symbol}>
                  Yahoo has no price for {own.name ?? symbol}, so it counts at yours: {formatPrice(own.price)} {own.currency} on {own.date}. Edit it to give a newer one.
                </p>
              ),
            )}
          {!loading &&
            holdings.flatMap(({ symbol, quote }) =>
              quote?.type === "MUTUALFUND" && quote.time !== undefined && localDate(new Date(quote.time * 1000)) !== localDate(new Date()) ? (
                <p key={symbol}>
                  {quote.name} is at its price of {localDate(new Date(quote.time * 1000))}: a fund has one price a day, and Yahoo can be some days behind.
                </p>
              ) : (
                []
              ),
            )}
          <p>Today counts moves in share prices and exchange rates since yesterday. A market that hasn&apos;t opened yet today counts as no move.</p>
          <p>
            Avg cost is for one share, in the currency it&apos;s quoted in. A foreign share&apos;s cost in {base} as well splits its gain: from price is what it would be had the exchange rate stood still, and from currency is the rest. Dividends aren&apos;t counted.
          </p>
        </div>
      )}
    </>
  );
}

/** "KO (in SEK), PEP (in USD and SEK)": the holdings missing an average cost, and in which currencies. */
const costsNeeded = (holdings: { symbol: string; needs?: string }[]) => holdings.map(({ symbol, needs }) => `${symbol} (in ${needs})`).join(", ");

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
        <td className="hidden text-muted @lg:table-cell">—</td>
      </>
    );
  }
  return (
    <>
      <td>{formatInteger(value)}</td>
      <td>{weight === undefined ? "—" : formatFraction(weight)}</td>
      <td className="hidden @lg:table-cell">{today === undefined ? "—" : <Move amount={today} />}</td>
    </>
  );
}

/** The gain's parts in whole numbers. The last is what the others leave of the rounded total, so they always add up to it. */
function GainParts({ total, price, unsplit }: { total: number; price: number; unsplit: number }) {
  const [fromPrice, rest] = [Math.round(price), Math.round(unsplit)];
  return (
    <p className="text-xs text-muted">
      From share prices <Move amount={fromPrice} />, from exchange rates <Move amount={Math.round(total) - fromPrice - rest} />
      {rest !== 0 && (
        <>
          , not split <Move amount={rest} />
        </>
      )}
    </p>
  );
}

/** The gain cells of a row, empty for cash. */
function GainCells({ gain }: { gain?: Gain }) {
  const none = <span className="text-muted">—</span>;
  const price = gain?.price === undefined ? undefined : Math.round(gain.price);
  return (
    <>
      <td className="hidden @2xl:table-cell">{gain ? <Move amount={gain.total} /> : none}</td>
      <td className={gain && toneOf(gain.total)}>{gain ? formatPercent(gain.percent) : none}</td>
      <td className="hidden @4xl:table-cell">{price === undefined ? none : <Move amount={price} />}</td>
      <td className="hidden @4xl:table-cell">{gain && price !== undefined ? <Move amount={Math.round(gain.total) - price} /> : none}</td>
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
        className="rounded-sm border border-border px-1 text-xs text-muted hover:border-accent hover:text-foreground focus-visible:outline focus-visible:outline-accent"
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
        className="rounded-sm px-1 text-muted hover:bg-hover hover:text-down"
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
      className="flex flex-wrap items-end gap-1.5"
    >
      <span className="w-14 py-0.5 text-muted">{label}</span>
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
  return (
    <label className={`${width} flex flex-col`}>
      <span className="text-xs text-muted">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" spellCheck={false} className={FIELD} />
    </label>
  );
}
