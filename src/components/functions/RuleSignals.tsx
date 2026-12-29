"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatInteger, formatPrice } from "@/lib/format";
import { createLocalStore } from "@/lib/localStore";
import { recordSays, SINCE, type TradeRecord } from "@/lib/pastTrades";
import { MAX_COST, readSetup, setupStore } from "@/lib/playgroundSetup";
import { called, canBuy, RULE, type SignalList, type Signals, type StockSignal } from "@/lib/ruleSignals";
import { ACTS, actOf, byAct, freshSays, headline, isDue, shortDay } from "@/lib/signalActs";
import { isOpen, type LoggedTrade } from "@/lib/signalTrades";
import { MAX_QUOTE_SYMBOLS } from "@/lib/types";
import { CommandLink } from "../PageLink";
import { toneOf } from "./Move";
import { BUTTON, EDGED } from "./portfolioLook";
import { Choice, SettingField } from "./SettingField";
import { ActMark, change, Distance, When } from "./SignalCells";
import { SignalFinder } from "./SignalFinder";
import { LogForm } from "./SignalLog";
import { Figures, FinishedTrades, MyResults } from "./SignalResults";
import { Slider } from "./Slider";
import { SourceError } from "./SourceError";
import { StockField } from "./StockField";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";
import { usePortfolio } from "./usePortfolio";
import { hasStocks, useIndexCloses, useNow, useSignalCheck, useSignalList, useSignalTrades } from "./useSignalList";
import { useWatchlist } from "./useWatchlist";

type OnOpen = (command: Command) => void;

/** How long the rule has to rest before it's checked: a slider on the move changes it many times a second. */
const REST = 200;

function useRested<T>(value: T): T {
  const [rested, setRested] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setRested(value), REST);
    return () => clearTimeout(timer);
  }, [value]);
  return rested;
}

/** Which stocks it shows, by its place among the choices. Kept, so that going back from a stock returns to them. */
const VIEWS = ["list", "index"];
const viewStore = createLocalStore("finterminal.signals.v1");

/** W SIGNALS: what your mean reversion rule says of each stock on a list by its last close, to buy, sell, hold or wait, and the trades you log. Or the S&P 500's stocks that fit it. */
export function RuleSignals({ onOpen }: { onOpen: OnOpen }) {
  const { list, error, change, saveError } = useSignalList();
  const logged = useSignalTrades();
  const { trades } = logged;
  const now = useNow();
  const view = useSyncExternalStore(viewStore.subscribe, viewStore.getSnapshot, viewStore.getServerSnapshot);
  const isIndex = view === "index";
  const rested = useRested(list);
  const check = useSignalCheck(isIndex ? undefined : rested, trades);

  if (!list || !trades) {
    const failed = error ?? logged.error;
    return failed ? (
      <SourceError error={failed} />
    ) : (
      <p role="status" className="text-muted">
        Loading your signals…
      </p>
    );
  }
  const show = (i: number) => viewStore.save(VIEWS[i]);
  return (
    <div className="@container h-full">
      <div className="-m-(--pad) flex min-h-[calc(100%+2*var(--pad))] flex-col @4xl:h-[calc(100%+2*var(--pad))] @4xl:flex-row">
        <div className="@container relative flex min-w-0 flex-1 flex-col gap-4 p-(--pad) @4xl:overflow-y-auto">
          {saveError && (
            <p role="alert" className="text-warn">
              Couldn&apos;t save: {saveError.message}
            </p>
          )}
          <div className="w-56 max-w-full">
            <Choice about="Stocks" untitled options={["Your list", "S&P 500"]} chosen={isIndex ? 1 : 0} onChoose={show} />
          </div>
          {isIndex ? (
            <SignalFinder list={list} rested={rested ?? list} owned={trades.filter(isOpen).map(({ symbol }) => symbol)} now={now} onChange={change} onOpen={onOpen} />
          ) : !hasStocks(list, trades) ? (
            <Empty onFind={() => show(1)} />
          ) : (
            <Checked list={list} trades={trades} save={logged.save} signals={check.data} error={check.error} now={now} onChange={change} onOpen={onOpen} />
          )}
        </div>
        {/* After the signals, which come first where it's narrow. */}
        <section aria-label="Your rule" className="relative flex shrink-0 flex-col gap-4 border-t border-border p-(--pad) @4xl:order-first @4xl:w-72 @4xl:overflow-y-auto @4xl:border-t-0 @4xl:border-r">
          <Rule list={list} onChange={change} onOpen={onOpen} />
          <Stocks list={list} onChange={change} />
          <p className="text-xs text-muted">
            Buy and Sell are what your rule says, not advice. It reads one day&apos;s close and trades at the next day&apos;s. You place every order yourself with your broker, then log it here: nothing here trades. The past is no forecast, and the stocks you know today are the ones that lasted.
          </p>
        </section>
      </div>
    </div>
  );
}

interface PartProps {
  list: SignalList;
  onChange: (list: SignalList) => void;
}

function Rule({ list, onChange, onOpen }: PartProps & { onOpen: OnOpen }) {
  const { rule, cost, places } = list;
  /** The Playground keeps its own rule, so it takes this one with it. */
  const take = () => {
    const setup = readSetup(setupStore.getSnapshot());
    setupStore.save(JSON.stringify({ ...setup, algorithm: RULE.id, cost, settings: { ...setup.settings, [RULE.id]: rule } }));
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Your rule</h2>
        <CommandLink command={{ fn: "LAB", args: [] }} onClickCapture={take} onOpen={onOpen} className="text-xs text-link hover:underline focus-visible:outline focus-visible:outline-accent">
          Try it in the Playground
        </CommandLink>
      </div>
      <div className="grid gap-x-8 gap-y-2 @md:grid-cols-2 @3xl:grid-cols-3 @4xl:grid-cols-1">
        {RULE.settings.map((setting) => (
          <SettingField key={setting.id} setting={setting} value={rule[setting.id]} onChange={(value) => onChange({ ...list, rule: { ...rule, [setting.id]: value } })} />
        ))}
        <div>
          <Slider label="Cost of each buy or sale" min={0} max={MAX_COST} step={0.0005} value={cost} text={`${(100 * cost).toFixed(2)}%`} onChange={(next) => onChange({ ...list, cost: next })} />
          <p className="text-xs text-muted">Your broker&apos;s fee, and the currency exchange for a foreign stock. Where there&apos;s a lowest fee, a small order costs more.</p>
        </div>
        <Slider label="Stocks at once" min={1} max={MAX_QUOTE_SYMBOLS} step={1} value={places} text={`${places}, ${Math.round(100 / places)}% each`} onChange={(next) => onChange({ ...list, places: next })} />
      </div>
      {!canBuy(rule) && (
        <p role="status" className="text-xs text-warn">
          No close can be {rule.swings.toFixed(1)} usual swings below a {rule.days}-day average that it&apos;s part of, so this rule never buys.
        </p>
      )}
    </div>
  );
}

/** What's on the list, and three ways to add to it. */
function Stocks({ list, onChange }: PartProps) {
  const { portfolio } = usePortfolio();
  const { symbols: watched = [] } = useWatchlist();
  const { symbols } = list;
  // Yahoo has no prices for a holding with a price of your own.
  const owned = portfolio?.holdings.filter(({ own }) => !own).map(({ symbol }) => symbol) ?? [];
  const add = (more: string[]) => onChange({ ...list, symbols: [...new Set([...symbols, ...more])].slice(0, MAX_QUOTE_SYMBOLS) });
  const full = symbols.length >= MAX_QUOTE_SYMBOLS;
  const lists = [
    { name: "all you own", from: owned },
    { name: "your watchlist", from: watched },
  ].filter(({ from }) => from.some((symbol) => !symbols.includes(symbol)));

  return (
    <div className="flex flex-col gap-1.5">
      {!full && <StockField label="Add a stock" without={symbols} onPick={({ symbol }) => add([symbol])} />}
      <p className="flex flex-wrap gap-x-2 text-xs text-muted">
        {symbols.length === 0 ? "None on the list yet." : `${symbols.length} on the list${full ? ", which is full" : ""}.`}
        {!full &&
          lists.map(({ name, from }) => (
            <button key={name} type="button" onClick={() => add(from)} className="text-link hover:underline focus-visible:outline focus-visible:outline-accent">
              Add {name}
            </button>
          ))}
      </p>
    </div>
  );
}

const Empty = ({ onFind }: { onFind: () => void }) => (
  <div className="max-w-prose">
    <p className="text-xl font-semibold tracking-tight">No stocks yet</p>
    <p className="mt-1 text-muted">
      Add the stocks you&apos;d trade by this rule, or{" "}
      <button type="button" onClick={onFind} className="text-link hover:underline focus-visible:outline focus-visible:outline-accent">
        find some in the S&amp;P 500
      </button>
      . After each day&apos;s close, each one says Buy, Sell, Hold or Wait, with the price where that changes. Log what you buy, and it tells you when to sell.
    </p>
  </div>
);

const CHECKING = "Checking…";

interface Row {
  symbol: string;
  name?: string;
  signal?: StockSignal;
  /** Why there's no signal. */
  missing?: string;
  /** What you've logged on it and still own. */
  trade?: LoggedTrade;
}

/** Each stock you own or have on the list: the ones that were checked, what to act on first, then the rest. */
function rowsOf({ symbols: listed }: SignalList, trades: LoggedTrade[], signals: Signals | undefined, now: Date): Row[] {
  const open = new Map(trades.filter(isOpen).map((trade) => [trade.symbol, trade]));
  const symbols = [...new Set([...open.keys(), ...listed])];
  // One from before a trade was logged says nothing about it.
  const checked = byAct(signals?.stocks ?? [], now).filter(({ symbol, mine }) => symbols.includes(symbol) && open.has(symbol) === (mine !== undefined));
  const rest = symbols.filter((symbol) => !checked.some((each) => each.symbol === symbol));
  const names = new Map([...trades, ...(signals?.stocks ?? [])].map(({ symbol, name }) => [symbol, name]));
  const why = (symbol: string) => {
    if (signals?.failed.includes(symbol)) return "Yahoo didn't answer";
    if (signals?.unknown.includes(symbol)) return "Yahoo doesn't know this symbol";
    return signals?.short.includes(symbol) ? "Under a year of prices" : CHECKING;
  };
  return [...checked.map((signal) => ({ symbol: signal.symbol, signal })), ...rest.map((symbol) => ({ symbol, missing: why(symbol) }))].map((row) => ({ ...row, name: names.get(row.symbol), trade: open.get(row.symbol) }));
}

interface CheckedProps extends PartProps {
  trades: LoggedTrade[];
  save: ReturnType<typeof useSignalTrades>["save"];
  signals?: Signals;
  error: Error | null;
  now: Date;
  onOpen: OnOpen;
}

function Checked({ list, trades, save, signals, error, now, onChange, onOpen }: CheckedProps) {
  /** The stock whose trade is being logged, and the button that opened it. */
  const [logging, setLogging] = useState<{ symbol: string; button: HTMLButtonElement }>();
  /** The trade just taken out, and the log before. */
  const [undo, setUndo] = useState<{ name: string; before: LoggedTrade[] }>();
  const index = useIndexCloses(trades);
  const rows = rowsOf(list, trades, signals, now);
  const stocks = rows.flatMap(({ signal }) => (signal ? [signal] : []));
  const none = <span className="text-muted">—</span>;
  const remove = (trade: LoggedTrade) =>
    save.mutate(
      trades.filter((each) => each !== trade),
      {
        onSuccess: () => {
          setLogging(undefined);
          setUndo({ name: called(trade), before: trades });
        },
      },
    );
  const log = (symbol: string, button: HTMLButtonElement) => {
    save.reset();
    setUndo(undefined);
    setLogging(logging?.symbol === symbol ? undefined : { symbol, button });
  };
  return (
    <>
      <div role="status">
        <p className="text-xl font-semibold tracking-tight">{stocks.length > 0 ? headline(stocks, now) : error || signals ? "Nothing could be checked." : `Checking ${rows.length} ${rows.length === 1 ? "stock" : "stocks"}…`}</p>
        <p className="text-xs text-muted">{freshSays(stocks, now)}</p>
      </div>
      {error && <SourceError error={error} />}
      {trades.length > 0 && <MyResults trades={trades} index={index.data} places={list.places} />}
      {/* A form shows its own. */}
      {save.error && !logging && (
        <p role="alert" className="text-warn">
          Couldn&apos;t save: {save.error.message}
        </p>
      )}
      {undo && (
        <p role="status">
          Took {undo.name} out of your log.{" "}
          <button type="button" autoFocus disabled={save.isPending} onClick={() => save.mutate(undo.before, { onSuccess: () => setUndo(undefined) })} className={`${BUTTON} text-link!`}>
            Undo
          </button>
        </p>
      )}
      {/* The titles stay at the very top: under the page's own space there, rows would show over them. */}
      <div className="@container [--edge:0px] @4xl:[&_thead]:-top-(--pad)">
        <Table<Row>
          label="Signals"
          rows={rows}
          id={({ symbol }) => symbol}
          open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
          under={({ symbol, signal, trade }) =>
            signal &&
            logging?.symbol === symbol && (
              <LogForm
                signal={signal}
                trade={trade}
                trades={trades}
                cost={list.cost}
                save={save}
                onRemove={remove}
                onClose={() => {
                  setLogging(undefined);
                  logging.button.focus();
                }}
              />
            )
          }
          columns={[
            {
              id: "name",
              title: "Stock",
              left: true,
              className: NAME,
              value: ({ symbol, name }) => name ?? symbol,
              cell: ({ symbol, name, signal }) => (
                <>
                  <StockName symbol={symbol} name={name} onOpen={onOpen} />
                  {signal && (
                    <span className="block text-xs whitespace-normal text-muted @lg:hidden">
                      <When signal={signal} rule={list.rule} now={now} />
                      {signal.mine && (
                        <span className="block">
                          <Owned mine={signal.mine} now={now} />
                        </span>
                      )}
                    </span>
                  )}
                </>
              ),
            },
            { id: "close", title: "Last close", show: "hidden @2xl:table-cell", value: ({ signal }) => signal?.close, cell: ({ signal }) => (signal ? formatPrice(signal.close) : none) },
            {
              id: "swings",
              title: "From its average",
              about: "The dot is the last close, and the line is the average, where the rule sells. It buys in the shaded end.",
              show: "hidden @5xl:table-cell",
              left: true,
              value: ({ signal }) => signal?.swings,
              cell: ({ signal }) => (signal?.swings === undefined ? none : <Distance swings={signal.swings} buysAt={-list.rule.swings} />),
            },
            {
              id: "signal",
              title: "Signal",
              about: "What your rule says now. Sell and Hold are for what you've logged buying.",
              left: true,
              value: ({ signal }) => (signal ? ACTS.indexOf(actOf(signal, now)) : undefined),
              cell: ({ signal, missing }) => (signal ? <ActMark act={actOf(signal, now)} /> : <span className={missing?.startsWith("Yahoo") ? "text-warn" : "text-muted"}>{missing}</span>),
            },
            {
              id: "when",
              title: "When",
              about: "The close to act at, or the price that would change the signal",
              show: "hidden @lg:table-cell",
              left: true,
              cell: ({ signal }) =>
                signal ? (
                  <span className={actOf(signal, now) === "Wait" ? "text-muted" : ""}>
                    <When signal={signal} rule={list.rule} now={now} />
                    {signal.mine && (
                      <span className="block text-xs text-muted @4xl:hidden">
                        <Owned mine={signal.mine} now={now} />
                      </span>
                    )}
                  </span>
                ) : (
                  none
                ),
            },
            {
              id: "own",
              title: "You own",
              about: "What you've logged, and your gain so far, with the cost of buying taken off and dividends left out",
              show: "hidden @4xl:table-cell",
              left: true,
              value: ({ signal }) => signal?.mine?.gain,
              cell: ({ signal }) => (signal?.mine ? <Owned mine={signal.mine} now={now} /> : none),
            },
            {
              id: "log",
              title: "Log",
              untitled: true,
              className: "w-px",
              // It stays while a stock is checked again, as what you've just logged is.
              cell: ({ symbol, name, signal, missing, trade }) =>
                (signal || missing === CHECKING) && (
                  <button
                    type="button"
                    aria-expanded={logging?.symbol === symbol}
                    aria-label={`I ${trade ? "sold" : "bought"} ${called({ symbol, name })}`}
                    title={trade ? "Log its sale, or take it out" : "Log what you paid for it, and when"}
                    onClick={(e) => {
                      e.stopPropagation();
                      log(symbol, e.currentTarget);
                    }}
                    className={signal && isDue(signal, now) ? `${EDGED} text-foreground!` : `${BUTTON} border border-transparent`}
                  >
                    I {trade ? "sold" : "bought"} it
                  </button>
                ),
            },
            {
              id: "remove",
              title: "Remove",
              untitled: true,
              className: "w-px",
              // What you own stays, on the list or not.
              cell: ({ symbol, trade }) =>
                !trade && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange({ ...list, symbols: list.symbols.filter((each) => each !== symbol) });
                    }}
                    aria-label={`Remove ${symbol}`}
                    title={`Remove ${symbol}`}
                    className={BUTTON}
                  >
                    ×
                  </button>
                ),
            },
          ]}
        />
      </div>
      <FinishedTrades trades={trades} index={index.data} now={now} busy={save.isPending} onRemove={remove} onOpen={onOpen} />
      {index.error && <SourceError error={index.error} />}
      {signals && <PastTrades record={signals.record} stocks={stocks.length} />}
    </>
  );
}

/** What you paid and when, and how it's doing. */
const Owned = ({ mine: { bought, price, gain }, now }: { mine: NonNullable<StockSignal["mine"]>; now: Date }) => (
  <>
    {shortDay(bought, now)} at {formatPrice(price)}
    {gain !== undefined && (
      <>
        , <span className={toneOf(gain)}>{change(gain)}</span>
      </>
    )}
  </>
);

const YEAR = SINCE.slice(0, 4);
const whole = (share: number) => `${(100 * share).toFixed(0)}%`;

/** All the past trades on the list, always beside what holding made, as most small gains win on any stock. */
function PastTrades({ record, stocks }: { record?: TradeRecord; stocks: number }) {
  if (stocks === 0) return null;
  const on = stocks === 1 ? "this stock" : `these ${stocks}`;
  if (!record) return <p className="border-y border-border py-2 text-muted">The rule has finished no trades on {on} since {YEAR}.</p>;
  const { trades, won, gain, over } = record;
  const figures = [
    { figure: formatInteger(trades), what: `${trades === 1 ? "trade" : "trades"} since ${YEAR} on ${on}` },
    { figure: whole(won), what: "won" },
    { figure: change(gain), what: "a trade, after costs" },
    { figure: change(gain - over), what: "holding for as long" },
  ];
  return <Figures label="Past trades" figures={figures} says={recordSays(record)} />;
}
