"use client";

import { useEffect, useState } from "react";
import { LONG } from "@/lib/algorithms";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatChange, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import { recordSays, SINCE, type Tally, type TradeRecord } from "@/lib/pastTrades";
import { MAX_COST, readSetup, setupStore } from "@/lib/playgroundSetup";
import { canBuy, closesSay, headline, inOrder, isNew, nextSays, RULE, type SignalList, type Signals, STANDS, standsSays, type StockSignal } from "@/lib/ruleSignals";
import { MAX_QUOTE_SYMBOLS } from "@/lib/types";
import { CommandLink } from "../PageLink";
import { toneOf } from "./Move";
import { BUTTON } from "./portfolioLook";
import { SettingField } from "./SettingField";
import { Slider } from "./Slider";
import { SourceError } from "./SourceError";
import { StockField } from "./StockField";
import { StockName } from "./StockName";
import { type Column, NAME, Table } from "./Table";
import { usePortfolio } from "./usePortfolio";
import { useSignalCheck, useSignalList } from "./useSignalList";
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

/** W SIGNALS: your mean reversion rule on a list of stocks, and what it has done on each by the last close. */
export function RuleSignals({ onOpen }: { onOpen: OnOpen }) {
  const { list, error, change, saveError } = useSignalList();
  const check = useSignalCheck(useRested(list));

  if (!list) {
    return error ? (
      <SourceError error={error} />
    ) : (
      <p role="status" className="text-muted">
        Loading your signals…
      </p>
    );
  }
  return (
    <div className="@container h-full">
      <div className="-m-(--pad) flex min-h-[calc(100%+2*var(--pad))] flex-col @4xl:h-[calc(100%+2*var(--pad))] @4xl:flex-row">
        <div className="@container flex min-w-0 flex-1 flex-col gap-4 p-(--pad) @4xl:overflow-y-auto">
          {saveError && (
            <p role="alert" className="text-warn">
              Couldn&apos;t save: {saveError.message}
            </p>
          )}
          {list.symbols.length === 0 ? <Empty /> : <Checked list={list} signals={check.data} error={check.error} onChange={change} onOpen={onOpen} />}
        </div>
        {/* After the signals, which come first where it's narrow. */}
        <section aria-label="Your rule" className="flex shrink-0 flex-col gap-4 border-t border-border p-(--pad) @4xl:order-first @4xl:w-72 @4xl:overflow-y-auto @4xl:border-t-0 @4xl:border-r">
          <Rule list={list} onChange={change} onOpen={onOpen} />
          <Stocks list={list} onChange={change} />
          <p className="text-xs text-muted">
            A signal means that a close met your rule, not that you should trade. It reads one day&apos;s close and trades at the next day&apos;s, on paper: nothing here places an order. The past is no forecast, and the stocks you know today are the ones that lasted.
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
  const { rule, cost } = list;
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
        <Slider label="Cost of each trade" min={0} max={MAX_COST} step={0.0005} value={cost} text={`${(100 * cost).toFixed(2)}%`} onChange={(next) => onChange({ ...list, cost: next })} />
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

const Empty = () => (
  <div className="max-w-prose">
    <p className="text-xl font-semibold tracking-tight">No stocks yet</p>
    <p className="mt-1 text-muted">
      Add the stocks you&apos;d trade by this rule. After each day&apos;s close you see which of them met it, the price where it next buys or sells, and how its past trades did.
    </p>
  </div>
);

interface Row {
  symbol: string;
  signal?: StockSignal;
  /** Why there's no signal. */
  missing?: string;
}

/** Each stock on the list: the ones that were checked in the order worth reading, then the rest. */
function rowsOf({ symbols }: SignalList, signals: Signals | undefined): Row[] {
  const checked = inOrder(signals?.stocks ?? []).filter(({ symbol }) => symbols.includes(symbol));
  const rest = symbols.filter((symbol) => !checked.some((each) => each.symbol === symbol));
  const why = (symbol: string) => {
    if (signals?.failed.includes(symbol)) return "Yahoo didn't answer";
    if (signals?.unknown.includes(symbol)) return "Yahoo doesn't know this symbol";
    return signals?.short.includes(symbol) ? "Under a year of prices" : "Checking…";
  };
  return [...checked.map((signal) => ({ symbol: signal.symbol, signal })), ...rest.map((symbol) => ({ symbol, missing: why(symbol) }))];
}

function Checked({ list, signals, error, onChange, onOpen }: PartProps & { signals?: Signals; error: Error | null; onOpen: OnOpen }) {
  const rows = rowsOf(list, signals);
  const stocks = rows.flatMap(({ signal }) => (signal ? [signal] : []));
  const none = <span className="text-muted">—</span>;
  return (
    <>
      <div role="status">
        <p className="text-xl font-semibold tracking-tight">{stocks.length > 0 ? headline(stocks) : error || signals ? "Nothing could be checked." : `Checking ${rows.length} ${rows.length === 1 ? "stock" : "stocks"}…`}</p>
        <p className="text-xs text-muted">{closesSay(stocks)}</p>
      </div>
      {error && <SourceError error={error} />}
      {signals && <PastTrades record={signals.record} stocks={stocks.length} />}
      {/* The titles stay at the very top: under the page's own space there, rows would show over them. */}
      <div className="@container [--edge:0px] @4xl:[&_thead]:-top-(--pad)">
        <Table<Row>
          label="Signals"
          rows={rows}
          id={({ symbol }) => symbol}
          open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
          columns={[
            { id: "name", title: "Stock", left: true, className: NAME, value: ({ symbol, signal }) => signal?.name ?? symbol, cell: ({ symbol, signal }) => <StockName symbol={symbol} name={signal?.name} onOpen={onOpen} /> },
            { id: "close", title: "Last close", show: "hidden @2xl:table-cell", value: ({ signal }) => signal?.close, cell: ({ signal }) => (signal ? formatPrice(signal.close) : none) },
            {
              id: "swings",
              title: "From its average",
              about: "The dot is the last close, and the line is the average, where the rule sells. It buys in the shaded end.",
              show: "hidden @6xl:table-cell",
              left: true,
              value: ({ signal }) => signal?.swings,
              cell: ({ signal }) => (signal?.swings === undefined ? none : <Distance swings={signal.swings} buysAt={-list.rule.swings} />),
            },
            {
              id: "stands",
              title: "The rule",
              about: "What the rule has done, not you",
              left: true,
              value: ({ signal }) => (signal ? STANDS.indexOf(signal.stands) : undefined),
              cell: ({ signal, missing }) =>
                signal ? (
                  <>
                    <Stands signal={signal} />
                    <span className="block text-xs text-muted @lg:hidden">{nextSays(signal)}</span>
                  </>
                ) : (
                  <span className={missing?.startsWith("Yahoo") ? "text-warn" : "text-muted"}>{missing}</span>
                ),
            },
            {
              id: "next",
              title: "Next",
              about: "The close that would make it act, at the close after",
              show: "hidden @lg:table-cell",
              left: true,
              cell: ({ signal }) => {
                const says = signal && nextSays(signal);
                if (!says) return none;
                return <span title={signal.buysOver !== undefined && signal.stands !== "under" ? `As long as it's over ${formatPrice(signal.buysOver)}, its ${LONG}-day average` : undefined}>{says}</span>;
              },
            },
            past("trades", "Trades", `How many the rule finished on it since ${YEAR}`, "hidden @5xl:table-cell", ({ trades }) => trades, formatInteger),
            past("won", "Won", "The share of them that made money", "hidden @5xl:table-cell", ({ won }) => won, whole),
            past("gain", "A trade", "What one made on average, after costs", "hidden @4xl:table-cell", ({ gain }) => gain, change),
            past("over", "Over holding", "How much more that is than holding it for as many days", "hidden @4xl:table-cell", ({ over }) => over, change),
            {
              id: "remove",
              title: "Remove",
              untitled: true,
              className: "w-px",
              cell: ({ symbol }) => (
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
    </>
  );
}

const YEAR = SINCE.slice(0, 4);
const whole = (share: number) => `${(100 * share).toFixed(0)}%`;
/** Adding 0 takes the minus off a -0. */
const change = (share: number) => `${formatChange(Math.round(1000 * share) / 10 + 0, 1)}%`;

/** A column about a stock's past trades. */
const past = (id: string, title: string, about: string, show: string, value: (tally: Tally) => number, text: (value: number) => string): Column<Row> => ({
  id,
  title,
  about,
  show,
  value: ({ signal }) => signal?.past && value(signal.past),
  cell: ({ signal }) => (signal?.past ? text(value(signal.past)) : <span className="text-muted">—</span>),
});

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
  return (
    <section aria-label="Past trades" className="flex flex-wrap items-center justify-between gap-x-10 gap-y-2 border-y border-border py-2">
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {figures.map(({ figure, what }) => (
          <div key={what} className="flex flex-col-reverse">
            <dt className="text-xs text-muted">{what}</dt>
            <dd className="text-lg leading-tight font-semibold">{figure}</dd>
          </div>
        ))}
      </dl>
      <p className="max-w-[46ch] text-xs">{recordSays(record)}</p>
    </section>
  );
}

/** Where the words need more. */
const WHY: Partial<Record<StockSignal["stands"], string>> = {
  spent: "It sold after the days you set, and doesn't buy the same fall twice",
  near: `A close low enough to buy would also be under its ${LONG}-day average, so none can`,
};

function Stands({ signal }: { signal: StockSignal }) {
  const { stands, trade } = signal;
  const quiet = !isNew(signal) && stands !== "owns";
  return (
    <span title={WHY[stands]} className={isNew(signal) ? "font-semibold" : quiet ? "text-muted" : ""}>
      {standsSays(signal)}
      {trade && (
        <>
          , <span className={toneOf(trade.gain)}>{formatPercent(100 * trade.gain)}</span>
        </>
      )}
    </span>
  );
}

/** How far over the average the picture goes, and how far past where it buys, in usual swings. */
const OVER = 1.5;
const PAST = 1;
const WIDTH = 160;

/** The last close on a line, from where the rule buys to a little over the average. */
function Distance({ swings, buysAt }: { swings: number; buysAt: number }) {
  const from = buysAt - PAST;
  const at = (value: number) => 5 + ((WIDTH - 10) * (Math.min(Math.max(value, from), OVER) - from)) / (OVER - from);
  const said = `${Math.abs(swings).toFixed(1)} usual swings ${swings < 0 ? "below" : "above"} its average`;
  return (
    <span title={said}>
      <span className="sr-only">{said}</span>
      <svg aria-hidden width={WIDTH} height={16} className="inline-block align-middle">
        <line x1={5} x2={WIDTH - 5} y1={8} y2={8} className="stroke-border" />
        <rect x={5} y={5} width={at(buysAt) - 5} height={6} className="fill-muted opacity-40" />
        <line x1={at(0)} x2={at(0)} y1={2} y2={14} className="stroke-muted" />
        <circle cx={at(swings)} cy={8} r={4.5} className="fill-foreground" />
      </svg>
    </span>
  );
}
