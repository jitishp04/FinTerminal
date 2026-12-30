"use client";

import { useEffect, useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatInteger, formatPrice } from "@/lib/format";
import { recordSays, SINCE, type TradeRecord } from "@/lib/pastTrades";
import { MAX_COST, readSetup, setupStore } from "@/lib/playgroundSetup";
import { called, canBuy, RULE, type SignalList, type Signals, type StockSignal } from "@/lib/ruleSignals";
import { ACTS, actOf, byAct, freshSays, headline, isDue, sellPrices, shortDay } from "@/lib/signalActs";
import { costOf, hasToFall, MARKETS, together, yours } from "@/lib/signalFinder";
import { isOpen, type LoggedTrade } from "@/lib/signalTrades";
import { MAX_QUOTE_SYMBOLS } from "@/lib/types";
import { CommandLink } from "../PageLink";
import { toneOf } from "./Move";
import { BUTTON, EDGED } from "./portfolioLook";
import { SettingField } from "./SettingField";
import { ActMark, change, Distance, When } from "./SignalCells";
import { LogForm } from "./SignalLog";
import { Figures, FinishedTrades, MyResults } from "./SignalResults";
import { Slider } from "./Slider";
import { SourceError } from "./SourceError";
import { StockField } from "./StockField";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";
import { usePortfolio } from "./usePortfolio";
import { Toggle } from "./Toggle";
import { hasStocks, type MarketLook, useIndexCloses, useMarkets, useNow, useSignalCheck, useSignalList, useSignalTrades } from "./useSignalList";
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

/** W SIGNALS: what your mean reversion rule says to buy, sell or hold by the last close, on the markets you choose, the stocks you follow and those you own by the trades you log. */
export function RuleSignals({ onOpen }: { onOpen: OnOpen }) {
  const { list, error, change, saveError } = useSignalList();
  const logged = useSignalTrades();
  const { trades } = logged;
  const now = useNow();
  const rested = useRested(list);
  const check = useSignalCheck(rested, trades);
  const markets = useMarkets(rested);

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
  return (
    <div className="@container h-full">
      <div className="-m-(--pad) flex min-h-[calc(100%+2*var(--pad))] flex-col @4xl:h-[calc(100%+2*var(--pad))] @4xl:flex-row">
        <div className="@container relative flex min-w-0 flex-1 flex-col gap-4 p-(--pad) @4xl:overflow-y-auto">
          {saveError && (
            <p role="alert" className="text-warn">
              Couldn&apos;t save: {saveError.message}
            </p>
          )}
          <Checked list={list} trades={trades} save={logged.save} signals={check.data} markets={markets} checking={hasStocks(list, trades) && check.isPending} error={check.error} now={now} onChange={change} onOpen={onOpen} />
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
  const { rule, cost, swedishCost, places } = list;
  /** The Playground keeps its own rule, so it takes this one with it. */
  const take = () => {
    const setup = readSetup(setupStore.getSnapshot());
    setupStore.save(JSON.stringify({ ...setup, algorithm: RULE.id, cost: costOf(list, setup.stock.symbol), settings: { ...setup.settings, [RULE.id]: rule } }));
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
          <Slider label="In Stockholm" min={0} max={MAX_COST} step={0.0005} value={swedishCost} text={`${(100 * swedishCost).toFixed(2)}%`} onChange={(next) => onChange({ ...list, swedishCost: next })} />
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

/** The stocks you follow besides those it finds, and three ways to add to them. */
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
      {!full && <StockField label="Follow one more stock" without={symbols} onPick={({ symbol }) => add([symbol])} />}
      <p className="flex flex-wrap gap-x-2 text-xs text-muted">
        {symbols.length === 0 ? "It's in the table whether it fits your rule or not." : `You follow ${symbols.length}${full ? ", and that's all it can" : ""}.`}
        {!full &&
          lists.map(({ name, from }) => (
            <button key={name} type="button" onClick={() => add(from)} className="text-link hover:underline focus-visible:outline focus-visible:outline-accent">
              Follow {name}
            </button>
          ))}
      </p>
    </div>
  );
}

/** How many it shows of the stocks that aren't yours and have nothing to act on, until you ask for the rest. */
const SHOWN = 12;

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

/** Every stock it has something to say of: what you own that isn't checked yet, then what to act on, then the rest, and those you follow that couldn't be checked. */
function rowsOf(list: SignalList, trades: LoggedTrade[], signals: Signals | undefined, found: StockSignal[], now: Date): Row[] {
  const open = new Map(trades.filter(isOpen).map((trade) => [trade.symbol, trade]));
  const checked = byAct(together(list, trades, signals?.stocks, found), now);
  const rest = yours(list, trades).filter((symbol) => !checked.some((each) => each.symbol === symbol));
  const names = new Map([...trades, ...(signals?.stocks ?? []), ...found].flatMap(({ symbol, name }) => (name ? [[symbol, name]] : [])));
  const why = (symbol: string) => {
    if (signals?.failed.includes(symbol)) return "Yahoo didn't answer";
    if (signals?.unknown.includes(symbol)) return "Yahoo doesn't know this symbol";
    return signals?.short.includes(symbol) ? "Under a year of prices" : CHECKING;
  };
  const missing = (owned: boolean) => rest.filter((symbol) => open.has(symbol) === owned).map((symbol) => ({ symbol, missing: why(symbol) }));
  return [...missing(true), ...checked.map((signal) => ({ symbol: signal.symbol, signal })), ...missing(false)].map((row) => ({ ...row, name: names.get(row.symbol), trade: open.get(row.symbol) }));
}

interface CheckedProps extends PartProps {
  trades: LoggedTrade[];
  save: ReturnType<typeof useSignalTrades>["save"];
  signals?: Signals;
  markets: MarketLook[];
  /** Whether your own stocks are still on their first check. */
  checking: boolean;
  error: Error | null;
  now: Date;
  onOpen: OnOpen;
}

function Checked({ list, trades, save, signals, markets, checking, error, now, onChange, onOpen }: CheckedProps) {
  /** The stock whose trade is being logged, and the button that opened it. */
  const [logging, setLogging] = useState<{ symbol: string; button: HTMLButtonElement }>();
  /** The trade just taken out, and the log before. */
  const [undo, setUndo] = useState<{ name: string; before: LoggedTrade[] }>();
  const index = useIndexCloses(trades);
  const [all, setAll] = useState(false);
  const every = rowsOf(list, trades, signals, markets.flatMap(({ finds }) => finds?.stocks ?? []), now);
  const stocks = every.flatMap(({ signal }) => (signal ? [signal] : []));
  const due = stocks.some((each) => isDue(each, now));
  const looking = markets.filter(({ isPending }) => isPending).map(({ name }) => name);
  // After a change to the rule, the last look's stocks stay until the new one is in.
  const stale = markets.some(({ isPlaceholderData }) => isPlaceholderData);
  const owns = trades.some(isOpen);
  const follows = (symbol: string) => list.symbols.includes(symbol);
  // Yours always show, and so does what to act on.
  const rows = all ? every : every.filter(({ symbol, trade, signal }, i) => i < SHOWN || trade || follows(symbol) || (signal && isDue(signal, now)));
  const heading = () => {
    if (!due && looking.length > 0) return `Looking through ${listed(looking)}…`;
    if (!due && checking) return "Checking your stocks…";
    if (stocks.length > 0 || markets.some(({ finds }) => finds)) return headline(stocks, now);
    return markets.length > 0 ? "Nothing could be checked." : "Choose a market to look through, or a stock to follow.";
  };
  const none = <span className="text-muted">—</span>;
  const prices = ({ symbol, signal, trade }: Row) => (signal ? sellPrices(signal, trade?.cost ?? costOf(list, symbol), now) : {});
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
      <LookIn list={list} markets={markets} onChange={onChange} />
      <div role="status">
        <p className="text-xl font-semibold tracking-tight">{heading()}</p>
        <p className="text-xs text-muted">
          {stale ? "Looking again, by the rule as it is now…" : <About markets={markets} looking={looking} due={due} fresh={freshSays(stocks, now)} />}
        </p>
      </div>
      {[...markets.map((market) => market.error), error].map((each, i) => each && <SourceError key={i} error={each} />)}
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
      <div hidden={rows.length === 0} aria-busy={stale} className={`@container [--edge:0px] @4xl:[&_thead]:-top-(--pad) ${stale ? "opacity-50 transition-opacity delay-300" : ""}`}>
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
                cost={costOf(list, symbol)}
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
              cell: ({ symbol, name, signal, trade }) => (
                <>
                  <StockName symbol={symbol} name={name} onOpen={onOpen} />
                  {signal && (
                    <span className="block text-xs whitespace-normal text-muted @lg:hidden">
                      <When signal={signal} rule={list.rule} now={now} />
                      <SellPrices {...prices({ symbol, signal, trade })} owned={signal.mine !== undefined} />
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
            { id: "up", title: "Up in a year", about: "Dividends counted, over 252 trading days, as your rule has it", show: owns ? "hidden @[90rem]:table-cell" : "hidden @7xl:table-cell", value: ({ signal }) => signal?.up, cell: ({ signal }) => (signal?.up === undefined ? none : change(signal.up, 0)) },
            { id: "close", title: "Last close", show: "hidden @2xl:table-cell", value: ({ signal }) => signal?.close, cell: ({ signal }) => (signal ? formatPrice(signal.close) : none) },
            {
              id: "swings",
              title: "From its average",
              about: "The dot is the last close, and the line is the average, where the rule sells. It buys in the shaded end.",
              show: owns ? "hidden @[90rem]:table-cell" : "hidden @5xl:table-cell",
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
              cell: ({ symbol, signal, trade }) =>
                signal ? (
                  <span className={actOf(signal, now) === "Wait" ? "text-muted" : ""}>
                    <When signal={signal} rule={list.rule} now={now} />
                    <span className="text-xs text-muted @6xl:hidden">
                      <SellPrices {...prices({ symbol, signal, trade })} owned={signal.mine !== undefined} />
                    </span>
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
              id: "fall",
              title: "Has to fall",
              about: "How far the price where the rule buys is from the last close",
              show: "hidden @3xl:table-cell",
              value: ({ signal }) => fallOf(signal),
              cell: ({ signal }) => {
                const fall = fallOf(signal);
                return fall === undefined ? none : change(fall);
              },
            },
            {
              id: "sells",
              title: "Sells over",
              about: "Where your rule sells now: back at the stock's average, whatever you paid. It moves a little each day.",
              show: "hidden @6xl:table-cell",
              value: (row) => prices(row).sells,
              cell: (row) => {
                const { sells } = prices(row);
                return sells === undefined ? none : formatPrice(sells);
              },
            },
            {
              id: "even",
              title: "Breaks even",
              about: "What a share has to be sold for to cover the cost of buying and selling. By what you paid, or before you buy, by the price it's bought under or the last close for a Buy.",
              show: "hidden @6xl:table-cell",
              value: (row) => prices(row).even,
              cell: (row) => {
                const { even } = prices(row);
                return even === undefined ? none : formatPrice(even);
              },
            },
            ...(owns
              ? [
                  {
                    id: "own",
                    title: "You own",
                    about: "What you've logged, and your gain so far, with the cost of buying taken off and dividends left out",
                    show: "hidden @4xl:table-cell",
                    left: true,
                    value: ({ signal }: Row) => signal?.mine?.gain,
                    cell: ({ signal }: Row) => (signal?.mine ? <Owned mine={signal.mine} now={now} /> : none),
                  },
                ]
              : []),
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
              title: "Follow",
              untitled: true,
              className: "w-px",
              cell: ({ symbol, trade }) =>
                !trade &&
                follows(symbol) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange({ ...list, symbols: list.symbols.filter((each) => each !== symbol) });
                    }}
                    aria-label={`Stop following ${symbol}`}
                    title={`Stop following ${symbol}`}
                    className={BUTTON}
                  >
                    ×
                  </button>
                ),
            },
          ]}
        />
      </div>
      {every.length > rows.length || all ? (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="self-start text-link hover:underline focus-visible:outline focus-visible:outline-accent">
          {all ? "Show the nearest only" : `Show all ${every.length}`}
        </button>
      ) : null}
      <FinishedTrades trades={trades} index={index.data} now={now} busy={save.isPending} onRemove={remove} onOpen={onOpen} />
      {index.error && <SourceError error={index.error} />}
      {signals && <PastTrades record={signals.record} stocks={signals.stocks.length} />}
    </>
  );
}

/** How far it has to fall for the rule to buy, where that's what it waits for. */
const fallOf = (signal?: StockSignal) => (signal && !signal.mine ? hasToFall(signal) : undefined);

const conjunction = new Intl.ListFormat("en-GB", { type: "conjunction" });
/** "the S&P 500 and Stockholm". */
const listed = (markets: string[]) => conjunction.format(markets.map((name) => (name === "Stockholm" ? name : name === "S&P 500" ? "the S&P 500" : "other large US stocks")));

/** The markets to look through, each with how many stocks that is once it's known. */
function LookIn({ list, markets, onChange }: PartProps & { markets: MarketLook[] }) {
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label="Look in" className="flex flex-wrap items-center gap-1">
        <span aria-hidden className="mr-1 text-muted">
          Look in
        </span>
        {MARKETS.map(({ id, name, about }) => {
          const on = list.markets.includes(id);
          const members = markets.find((each) => each.id === id)?.finds?.members;
          return (
            <Toggle key={id} pressed={on} title={about} onClick={() => onChange({ ...list, markets: on ? list.markets.filter((each) => each !== id) : [...list.markets, id] })}>
              {name}
              {members !== undefined && <span className="ml-1.5 opacity-70">{members}</span>}
            </Toggle>
          );
        })}
      </div>
      {list.markets.includes("us") && <p className="text-xs text-muted">Other large US stocks gave more buys in a test since 2001, but not more money, and their worst trades lost twice as much as the S&amp;P 500&apos;s.</p>}
    </div>
  );
}

/** The two prices to sell by, where they have no columns. What it waits for already says where one you own is sold. */
function SellPrices({ sells, even, owned }: ReturnType<typeof sellPrices> & { owned: boolean }) {
  const over = sells !== undefined && !owned;
  return (
    even !== undefined && (
      <span className="block">
        {over && <span className="whitespace-nowrap">sells over {formatPrice(sells)},</span>}{" "}
        <span className="whitespace-nowrap">breaks even at {formatPrice(even)}</span>
      </span>
    )
  );
}

/** When the closes are from, and which stocks these are. */
function About({ markets, looking, due, fresh }: { markets: MarketLook[]; looking: string[]; due: boolean; fresh: string }) {
  const done = markets.flatMap(({ finds }) => finds ?? []);
  const total = (of: (each: (typeof done)[number]) => number) => done.reduce((sum, each) => sum + of(each), 0);
  const failed = total((each) => each.failed);
  return (
    <>
      {fresh && `${fresh}. `}
      {done.length > 0 && `It looked through ${formatInteger(total(({ members }) => members) - failed)} stocks: ${total(({ stocks }) => stocks.length)} make money and fit your rule.`}
      {failed > 0 && <span className="text-warn"> Yahoo didn&apos;t answer for {failed}.</span>}
      {looking.length > 0 && (due ? ` Still looking through ${listed(looking)}.` : " It reads three years of prices for each stock that could fit your rule, which takes some seconds the first time.")}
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

/** All the past trades on the stocks you follow or own, always beside what holding made, as most small gains win on any stock. */
function PastTrades({ record, stocks }: { record?: TradeRecord; stocks: number }) {
  if (stocks === 0) return null;
  const on = `the ${stocks === 1 ? "one" : stocks} you follow or own`;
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
