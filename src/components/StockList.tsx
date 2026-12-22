"use client";

import { useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Command } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { formatFraction, formatPercent, formatPrice } from "@/lib/format";
import { sparkPoints } from "@/lib/macro";
import { commandAt, placeOf, STOCK, type Tab } from "@/lib/pages";
import type { Portfolio } from "@/lib/portfolio";
import { type ListId, listStore, parseChoice, pickList, type Sort, sortStocks, type StockRow, tabFor } from "@/lib/stockList";
import { toneOf } from "./functions/Move";
import { QuotesError, useQuotes } from "./functions/quotes";
import { SourceError } from "./functions/SourceError";
import { Toggle } from "./functions/Toggle";
import { usePortfolio, useValued } from "./functions/usePortfolio";
import { useWatchlist } from "./functions/useWatchlist";
import { CommandLink, PageLink } from "./PageLink";

const HOUR = 60 * 60_000;
const LINE = { width: 40, height: 20 };

/** The list's id, for the button that opens it where there's no room for it. */
export const STOCK_LIST = "your-stocks";

interface StockListProps {
  /** Its place around the page. */
  className?: string;
  /** What the page shows. */
  current?: Command;
  onOpen: (command: Command) => void;
}

/** What you own, or what you watch, beside the page. In a narrow window it's behind a button, and comes over the page. */
export function StockList({ className = "", current, onOpen }: StockListProps) {
  const { portfolio, error: portfolioError } = usePortfolio();
  const { symbols: watched, error: watchlistError } = useWatchlist();
  const last = parseChoice(useSyncExternalStore(listStore.subscribe, listStore.getSnapshot, listStore.getServerSnapshot));
  // Until you choose one here, the list is the one that has the stock on screen.
  const [chosen, setChosen] = useState<ListId>();
  const own = portfolio?.holdings.map(({ symbol }) => symbol) ?? [];
  const list = chosen ?? pickList(last.list, current?.symbol, { own, watched: watched ?? [] });
  const save = (choice: Partial<typeof last>) => listStore.save(JSON.stringify({ ...last, ...choice }));
  const panel = useRef<HTMLElement>(null);

  const error = list === "own" ? !portfolio && portfolioError : !watched && watchlistError;
  const waiting = (!portfolio && !portfolioError) || (!watched && !watchlistError);
  const shared = { current, sort: last.sort, onOpen, onPick: () => panel.current?.hidePopover() };

  return (
    <section
      ref={panel}
      id={STOCK_LIST}
      popover="auto"
      aria-label="Your stocks"
      onToggle={(e) => e.newState === "open" && panel.current?.querySelector<HTMLElement>("li a[tabindex='0']")?.focus()}
      className={`fixed inset-y-0 left-0 h-dvh max-h-none w-76 max-w-[85vw] flex-col border-r border-border bg-background text-foreground backdrop:bg-background/70 open:flex beside:static beside:flex beside:h-auto beside:min-h-0 ${className}`}
    >
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3 text-xs">
        <div role="group" aria-label="Which stocks" className="-ml-1.5 flex gap-0.5">
          {(["own", "watched"] as const).map((id) => (
            <Toggle
              key={id}
              pressed={id === list}
              onClick={() => {
                setChosen(id);
                save({ list: id });
              }}
            >
              {id === "own" ? "You own" : "Watchlist"}
            </Toggle>
          ))}
        </div>
        <select
          aria-label="Sort by"
          value={last.sort}
          onChange={(e) => save({ sort: e.target.value as Sort })}
          className="rounded-sm border border-border bg-panel px-1 py-0.5 focus-visible:outline focus-visible:outline-accent"
        >
          <option value="size">{list === "own" ? "Largest first" : "Your order"}</option>
          <option value="move">Today&apos;s move</option>
          <option value="name">Name</option>
        </select>
      </div>
      {waiting ? (
        <p role="status" className="p-3 text-muted">
          Loading your stocks…
        </p>
      ) : error ? (
        <div className="p-3">
          <SourceError error={error} />
        </div>
      ) : list === "own" ? (
        <Owned portfolio={portfolio!} {...shared} />
      ) : (
        <Watched symbols={watched!} {...shared} />
      )}
    </section>
  );
}

interface SharedProps extends Omit<StockListProps, "className"> {
  sort: Sort;
  /** After a click on one, not a move with the arrow keys. */
  onPick: () => void;
}

function Owned({ portfolio, ...shared }: SharedProps & { portfolio: Portfolio }) {
  const { valued, loading, error, hasData } = useValued(portfolio);
  if (portfolio.holdings.length === 0) return <Empty href="/portfolio">Add what you own on the Portfolio page</Empty>;
  const rows = valued.holdings.map(({ symbol, quote, own, weight }): StockRow => ({
    symbol,
    name: quote?.name ?? own?.name ?? symbol,
    type: quote ? quote.type : loading || error ? undefined : null,
    // Until every price is in, each share would come out too large.
    weight: loading ? undefined : weight,
    price: quote?.price ?? (loading ? undefined : own?.price),
    move: quote?.changePercent,
  }));
  // Yahoo has nothing to draw for a holding with a price of your own.
  const drawn = portfolio.holdings.flatMap(({ symbol, own }) => (own ? [] : symbol));
  return <Rows rows={rows} drawn={drawn} loading={loading} error={error} hasData={hasData} {...shared} />;
}

function Watched({ symbols, ...shared }: SharedProps & { symbols: string[] }) {
  const { quotes, loading, error, hasData } = useQuotes(symbols);
  if (symbols.length === 0) return <Empty href="/watchlist">Add stocks on the Watchlist page</Empty>;
  const rows = symbols.map((symbol): StockRow => {
    const quote = quotes.get(symbol);
    return { symbol, name: quote?.name ?? symbol, type: quote ? quote.type : loading || error ? undefined : null, price: quote?.price, move: quote?.changePercent };
  });
  return <Rows rows={rows} drawn={symbols} loading={loading} error={error} hasData={hasData} {...shared} />;
}

const Empty = ({ href, children }: { href: string; children: string }) => (
  <p className="p-3 text-muted">
    Nothing here yet.{" "}
    <PageLink href={href} className="text-link hover:underline">
      {children}
    </PageLink>
  </p>
);

interface RowsProps extends SharedProps {
  rows: StockRow[];
  /** The symbols with a line. */
  drawn: string[];
  loading: boolean;
  error: Error | null;
  hasData: boolean;
}

function Rows({ rows, drawn, loading, error, hasData, current, sort, onOpen, onPick }: RowsProps) {
  const lines = useQuery({
    queryKey: ["lines", drawn],
    queryFn: async () => (await fetchApi<{ lines: Record<string, number[]> }>(`/api/lines?symbols=${drawn.map(encodeURIComponent).join(",")}`)).lines,
    enabled: drawn.length > 0,
    staleTime: HOUR,
  });
  // Prices keep moving. While you're in the list it keeps its order, so the next one down is the one you see there.
  const [held, setHeld] = useState<string[]>();
  const sorted = sortStocks(rows, sort, held);

  // A stock without the tab you're on opens on its first one. The next that has the tab opens on it again.
  const [missed, setMissed] = useState<{ symbol: string; tab: Tab }>();
  const tabFrom = (page?: Command | null) => {
    const tab = page?.symbol ? placeOf(page).tab : STOCK.tabs[0];
    return missed && missed.symbol === page?.symbol && tab === STOCK.tabs[0] ? missed.tab : tab;
  };
  const commandFor = (row: StockRow, tab: Tab): Command => ({ fn: tabFor(row, tab).fn, symbol: row.symbol, args: [] });
  const open = (row: StockRow) => {
    // From the address itself: with keys pressed quickly, what's on screen is a stock or two behind it.
    const tab = tabFrom(commandAt(window.location.pathname));
    setMissed(tabFor(row, tab) === tab ? undefined : { symbol: row.symbol, tab });
    onOpen(commandFor(row, tab));
  };
  const symbol = current?.symbol;
  const tab = tabFrom(current);

  const list = useRef<HTMLUListElement>(null);
  const onScreen = sorted.findIndex((row) => row.symbol === symbol);
  const listed = onScreen >= 0;
  useEffect(() => {
    list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [symbol, sort, loading, listed]);

  /** ↑ and ↓ go to the next stock and open it. Held down, they only go past, and what they stop on opens. */
  function onKey(e: KeyboardEvent) {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!by || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const links = [...list.current!.querySelectorAll("a")];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next = e.type === "keyup" ? at : at + by;
    if (!links[next]) return;
    links[next].focus();
    if (!e.repeat) open(sorted[next]);
  }

  return (
    <>
      {error && (
        <div className="px-3 py-2">
          <QuotesError error={error} hasData={hasData} />
        </div>
      )}
      <ul
        ref={list}
        onKeyDown={onKey}
        onKeyUp={onKey}
        onFocus={() => setHeld((order) => order ?? sorted.map((row) => row.symbol))}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(undefined)}
        className="relative min-h-0 flex-1 overflow-y-auto"
      >
        {sorted.map((row, i) => {
          const selected = i === onScreen;
          const line = lines.data?.[row.symbol] ?? [];
          return (
            <li key={row.symbol} className="border-b border-border">
              <CommandLink
                command={commandFor(row, tab)}
                onOpen={() => {
                  open(row);
                  onPick();
                }}
                title={row.name}
                // Tab goes to the list once, and the arrow keys through it.
                tabIndex={i === Math.max(onScreen, 0) ? 0 : -1}
                aria-current={selected ? "page" : undefined}
                className={`grid grid-cols-[minmax(0,1fr)_2.5rem_4.5rem] items-center gap-2 border-l-3 py-(--row) pr-3 pl-2.25 focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-accent ${selected ? "border-accent bg-selected" : "border-transparent hover:bg-hover"}`}
              >
                <span className="min-w-0">
                  <span className={`block truncate font-semibold ${selected ? "text-on-selected" : ""}`}>{row.name}</span>
                  <span className="block truncate text-xs text-muted">{[row.symbol, row.weight !== undefined && formatFraction(row.weight)].filter(Boolean).join(" · ")}</span>
                </span>
                <svg aria-hidden width={LINE.width} height={LINE.height} className="overflow-visible text-muted">
                  {line.length > 1 && <polyline points={sparkPoints(line, LINE.width, LINE.height)} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />}
                </svg>
                <span className="text-right whitespace-nowrap">
                  <span className="block">{row.price === undefined ? (loading ? "…" : "—") : formatPrice(row.price)}</span>
                  <span className={`block text-xs ${toneOf(Math.round(100 * (row.move ?? 0)))}`}>{row.move === undefined ? "\u00a0" : formatPercent(row.move)}</span>
                </span>
              </CommandLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}
