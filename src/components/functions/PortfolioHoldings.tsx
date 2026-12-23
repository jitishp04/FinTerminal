import { type ReactNode, useEffect, useRef, useState } from "react";
import { localDate } from "@/lib/changes";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatFraction, formatInteger, formatPercent, formatPrice } from "@/lib/format";
import type { Cash, Portfolio, ValuedPortfolio, Worth } from "@/lib/portfolio";
import { driftOf, NO_RULES, percentText, type TargetRow } from "@/lib/targets";
import { Move, toneOf } from "./Move";
import { CashForm, HoldingForm } from "./PortfolioForms";
import { ImportButton, type PickedFile, PortfolioImport } from "./PortfolioImport";
import { BUTTON, EDGED, formatShares, SUMMARY } from "./portfolioLook";
import { signalColumns, useSignals } from "./signals";
import { StockName } from "./StockName";
import { type Column, NAME, Table } from "./Table";
import { Toggle } from "./Toggle";
import type { usePortfolio } from "./usePortfolio";

type Holding = ValuedPortfolio["holdings"][number];

/** A holding, or some cash. */
interface Row {
  name: string;
  worth: Worth;
  symbol?: string;
  holding?: Holding;
  cash?: Cash;
  target?: TargetRow;
}

/** What's open beside the table. */
type Beside = { what: "holding"; symbol?: string } | { what: "cash"; currency?: string } | { what: "import"; file: PickedFile };

interface HoldingsProps {
  portfolio: Portfolio;
  valued: ValuedPortfolio;
  loading: boolean;
  save: ReturnType<typeof usePortfolio>["save"];
  /** The portfolio's tabs, which its buttons go beside. */
  tabs: ReactNode;
  onOpen: (command: Command) => void;
}

/** Each holding: what it's worth, its share beside its target, and how it's doing. Adding, changing and importing open beside the table. */
export function PortfolioHoldings({ portfolio, valued, loading, save, tabs, onOpen }: HoldingsProps) {
  const [costs, setCosts] = useState(false);
  const [beside, setBeside] = useState<Beside>();
  // What was just removed or imported, and the portfolio before that: a stray click shouldn't lose what was typed.
  const [undo, setUndo] = useState<{ done: string; before: Portfolio }>();
  const [unread, setUnread] = useState<string>();
  const signals = useSignals(valued.holdings.map(({ symbol }) => symbol));
  // The button that opened what's beside, which takes the focus back.
  const opener = useRef<HTMLElement>(null);
  const add = useRef<HTMLButtonElement>(null);

  function show(next: Beside, from: HTMLElement | null) {
    opener.current = from;
    save.reset();
    setUndo(undefined);
    setUnread(undefined);
    setBeside(next);
  }
  function close() {
    save.reset();
    setBeside(undefined);
    (opener.current?.isConnected ? opener.current : add.current)?.focus();
  }
  function change(next: Portfolio, done?: () => void) {
    setUndo(undefined);
    save.mutate(next, { onSuccess: done });
  }
  /** Saves something a click can take back. */
  function changeWithUndo(next: Portfolio, done: string) {
    change(next, () => {
      setBeside(undefined);
      setUndo({ done, before: portfolio });
    });
  }

  const empty = valued.holdings.length === 0 && valued.cash.length === 0;
  const targets = new Map(driftOf(valued, { sectors: [], currencies: [] }, portfolio.rules).holdings.map((each) => [each.symbol, each]));
  const rows = valued.holdings.map((holding): Row => ({ name: holding.quote?.name ?? holding.own?.name ?? holding.symbol, worth: holding, symbol: holding.symbol, holding, target: targets.get(holding.symbol) }));
  const cash = valued.cash.map((each): Row => ({ name: `${each.currency} cash`, worth: each, cash: each }));
  const longest = Math.max(...[...rows, ...cash].flatMap(({ worth, target }) => [worth.weight ?? 0, target?.target ?? 0]));

  const name: Column<Row> = {
    id: "name",
    title: "Holding",
    left: true,
    className: NAME,
    value: (row) => row.name,
    cell: (row) => (row.symbol ? <StockName symbol={row.symbol} name={row.name} onOpen={onOpen} /> : row.name),
  };
  const value: Column<Row> = {
    id: "value",
    title: "Value",
    value: ({ worth }) => worth.value,
    cell: ({ worth }) => (worth.value === undefined ? <span className="text-muted">{loading ? "…" : worth.missing}</span> : formatInteger(worth.value)),
  };
  const gain: Column<Row> = {
    id: "gain",
    title: "Gain",
    show: "hidden @4xl:table-cell",
    value: ({ holding }) => holding?.gain?.total,
    cell: ({ holding }) => (holding?.gain ? <Move amount={holding.gain.total} /> : NONE),
  };
  const gainPercent: Column<Row> = {
    id: "gain-percent",
    title: "Gain %",
    value: ({ holding }) => holding?.gain?.percent,
    cell: ({ holding }) => (holding?.gain ? <span className={toneOf(holding.gain.total)}>{formatPercent(holding.gain.percent)}</span> : NONE),
  };
  const edit: Column<Row> = {
    id: "edit",
    title: "Change",
    untitled: true,
    className: "w-px",
    cell: ({ symbol, cash: held, name: of }) => (
      <button
        type="button"
        aria-label={`Edit ${symbol ?? of}`}
        onClick={(e) => {
          // The row's own click opens the holding.
          e.stopPropagation();
          show(symbol ? { what: "holding", symbol } : { what: "cash", currency: held?.currency }, e.currentTarget);
        }}
        className={`${BUTTON} py-0! text-xs`}
      >
        Edit
      </button>
    ),
  };
  const overview: Column<Row>[] = [
    name,
    value,
    {
      id: "share",
      title: "Share",
      about: "Its share of the whole portfolio, cash included. The line on a bar is your target.",
      value: ({ worth }) => worth.weight,
      cell: (row) => <Share {...row} longest={longest} />,
    },
    {
      id: "today",
      title: "Today",
      about: "What it moved today, exchange rates included",
      show: "hidden @4xl:table-cell",
      value: ({ worth }) => worth.today,
      cell: ({ worth }) => (worth.today === undefined ? NONE : <Move amount={worth.today} />),
    },
    {
      id: "today-percent",
      title: "Today %",
      show: "hidden @md:table-cell",
      value: ({ worth }) => todayPercent(worth),
      cell: ({ worth }) => (todayPercent(worth) === undefined ? NONE : <span className={toneOf(Math.round(worth.today!))}>{formatPercent(todayPercent(worth)!)}</span>),
    },
    gain,
    gainPercent,
    ...signalColumns<Row>(signals, onOpen, { trend: "hidden @xl:table-cell", zone: "hidden @2xl:table-cell" }),
    edit,
  ];
  const bought: Column<Row>[] = [
    name,
    { id: "shares", title: "Shares", value: ({ holding }) => holding?.shares, cell: ({ holding, cash: held }) => (holding ? formatShares(holding.shares) : formatPrice(held!.amount, 2)) },
    { id: "cost", title: "Avg cost", show: "hidden @lg:table-cell", value: ({ holding }) => holding?.cost, cell: ({ holding }) => (holding?.cost === undefined ? NONE : formatPrice(holding.cost)) },
    {
      id: "price",
      title: "Price",
      show: "hidden @md:table-cell",
      value: ({ holding }) => priceOf(holding)?.price,
      cell: ({ holding }) => {
        const price = priceOf(holding);
        return price ? (
          <>
            {formatPrice(price.price)} <span className="text-xs text-muted">{price.currency}</span>
          </>
        ) : (
          NONE
        );
      },
    },
    value,
    gain,
    gainPercent,
    ...(["price", "rate"] as const).map(
      (part): Column<Row> => ({
        id: `from-${part}`,
        title: part === "price" ? "From price" : "From currency",
        about: part === "price" ? "What the gain would be had the exchange rate stood still" : "The rest of the gain",
        show: "hidden @3xl:table-cell",
        value: ({ holding }) => gainParts(holding)?.[part],
        cell: ({ holding }) => (gainParts(holding) ? <Move amount={gainParts(holding)![part]} /> : NONE),
      }),
    ),
    edit,
  ];

  const saveError = save.error && (
    <p role="alert" className="text-down">
      Couldn&apos;t save: {save.error.message}
    </p>
  );
  const form = { portfolio, busy: save.isPending, onSave: change, onClose: close, onRemove: (next: Portfolio, of: string) => changeWithUndo(next, `Removed ${of}`) };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        {tabs}
        <div className="flex flex-wrap items-center gap-1.5">
          {!empty && (
            <div role="group" aria-label="Columns" className="mr-3 flex gap-0.5">
              <Toggle pressed={!costs} onClick={() => setCosts(false)}>
                Overview
              </Toggle>
              <Toggle pressed={costs} onClick={() => setCosts(true)}>
                Shares and cost
              </Toggle>
            </div>
          )}
          <button ref={add} type="button" onClick={(e) => show({ what: "holding" }, e.currentTarget)} className={EDGED}>
            Add a holding
          </button>
          <button type="button" onClick={(e) => show({ what: "cash" }, e.currentTarget)} className={EDGED}>
            Add cash
          </button>
          <ImportButton
            onRead={(file) => show({ what: "import", file }, null)}
            onError={(error) => {
              setBeside(undefined);
              setUnread(error);
            }}
          />
        </div>
      </div>
      {unread && (
        <p role="alert" className="text-down">
          {unread}
        </p>
      )}
      {!beside && saveError}

      <div className={`grid items-start gap-x-6 gap-y-3 ${beside && (beside.what === "import" ? "@4xl:grid-cols-[minmax(0,1fr)_minmax(0,43rem)]" : "@4xl:grid-cols-[minmax(0,1fr)_19rem]")}`}>
        <div className="@container flex min-w-0 flex-col gap-2">
          {empty ? (
            <p role="status" className="text-muted">
              Nothing here yet. Import your broker&apos;s file, or add what you own: it&apos;s kept on this PC only.
            </p>
          ) : (
            <>
              {!loading && <Warnings holdings={valued.holdings} />}
              {signals.problems.map((problem) => (
                <p key={problem} role="status" className="text-warn">
                  {problem}
                </p>
              ))}
              {/* Keyed, as each has its own columns to sort by. */}
              <Table
                key={String(costs)}
                label="Holdings"
                columns={costs ? bought : overview}
                rows={rows}
                last={cash}
                id={(row) => row.symbol ?? row.name}
                start={{ by: "value", descending: true }}
                open={({ symbol }) => (symbol ? () => onOpen(tickerCommand(symbol)) : undefined)}
              />
              {!loading && <Notes valued={valued} base={portfolio.base} margin={valued.holdings.some(({ target }) => target !== undefined) ? (portfolio.rules ?? NO_RULES).margin : undefined} />}
            </>
          )}
        </div>
        {beside && (
          <SidePanel title={titleOf(beside)} onClose={close} stays={beside.what !== "import"}>
            {saveError}
            {beside.what === "import" ? (
              <PortfolioImport key={beside.file.name} portfolio={portfolio} file={beside.file} busy={save.isPending} onCancel={close} onSave={(next, count) => changeWithUndo(next, `Saved ${count} holdings from ${beside.file.name}`)} />
            ) : beside.what === "cash" ? (
              <CashForm key={beside.currency ?? ""} {...form} editing={portfolio.cash.find(({ currency }) => currency === beside.currency)} />
            ) : (
              <HoldingForm key={beside.symbol ?? ""} {...form} loading={loading} editing={valued.holdings.find(({ symbol }) => symbol === beside.symbol)} />
            )}
          </SidePanel>
        )}
      </div>

      {undo && (
        <p role="status" className="sticky bottom-0 flex items-center gap-2 self-start rounded-sm border border-border bg-panel px-3 py-1.5">
          {undo.done}.
          <button type="button" autoFocus disabled={save.isPending} onClick={() => change(undo.before)} className={`${BUTTON} text-link!`}>
            Undo
          </button>
          <button type="button" aria-label="Dismiss" onClick={() => setUndo(undefined)} className={BUTTON}>
            ×
          </button>
        </p>
      )}
    </>
  );
}

const NONE = <span className="text-muted">—</span>;

const titleOf = (beside: Beside) => {
  if (beside.what === "import") return "Import a file";
  if (beside.what === "cash") return beside.currency ? `Change ${beside.currency} cash` : "Add cash";
  return beside.symbol ? `Change ${beside.symbol}` : "Add a holding";
};

/** What's open beside the table, or in a narrow panel over it. */
function SidePanel({ title, stays, onClose, children }: { title: string; stays: boolean; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  // A form follows you down the table. An import is as long as its file, so it's read from its top.
  useEffect(() => {
    if (!stays) panel.current?.scrollIntoView({ block: "nearest" });
  }, [stays]);
  return (
    <section
      ref={panel}
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !stays) return;
        e.preventDefault();
        onClose();
      }}
      className={`order-first flex min-w-0 flex-col gap-2 rounded-sm border border-border p-3 @4xl:order-none ${stays ? "@4xl:sticky @4xl:top-0" : ""}`}
    >
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** What it moved today, in percent of what it was worth before. */
const todayPercent = ({ value, today }: Worth) => (value === undefined || today === undefined || value === today ? undefined : (100 * today) / (value - today));

/** Yahoo's price, or yours where it has none. */
const priceOf = (holding?: Holding) => holding?.quote ?? holding?.own;

/** The gain's parts in whole numbers, which add up to the gain as it's shown. */
function gainParts(holding?: Holding) {
  const gain = holding?.gain;
  if (gain?.price === undefined) return undefined;
  const price = Math.round(gain.price);
  return { price, rate: Math.round(gain.total) - price };
}

/** A row's share of the portfolio, as a bar with a line at its target. */
function Share({ worth: { weight }, target, longest }: Row & { longest: number }) {
  if (weight === undefined) return NONE;
  const width = (part: number) => `${(100 * part) / longest}%`;
  const color = target?.mark ? "text-warn" : "";
  return (
    <span title={target?.target === undefined ? undefined : `${percentText(target.target)}% is your target`} className="flex items-center justify-end gap-2">
      <span className={color}>{formatFraction(weight)}</span>
      {target?.mark && <span className="sr-only">, {target.mark} your target</span>}
      <span aria-hidden className={`relative hidden h-1.5 w-24 rounded-full bg-border @3xl:block @5xl:w-36 ${color}`}>
        <span className="absolute inset-y-0 left-0 rounded-full bg-current" style={{ width: width(weight) }} />
        {target?.target !== undefined && <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground ring-1 ring-background" style={{ left: width(target.target) }} />}
      </span>
    </span>
  );
}

/** Costs that look mistyped. */
const Warnings = ({ holdings }: { holdings: Holding[] }) =>
  holdings.map(
    ({ symbol, oddRate }) =>
      oddRate && (
        <p key={symbol} role="status" className="text-warn">
          Check {symbol}&apos;s average costs: they make {oddRate.pair} {formatPrice(oddRate.bought, 2)} when you bought, and it&apos;s {formatPrice(oddRate.now, 2)} now.
        </p>
      ),
  );

/** "KO (in SEK), PEP (in USD and SEK)": the holdings missing an average cost, and in which currencies. */
const costsNeeded = (holdings: Holding[]) => holdings.map(({ symbol, needs }) => `${symbol} (in ${needs})`).join(", ");

/** What the figures leave out, and what they mean. `margin` is how far off its target a holding may be, with any target set. */
function Notes({ valued: { holdings, gain }, base, margin }: { valued: ValuedPortfolio; base: string; margin?: number }) {
  const noGain = holdings.filter((each) => each.needs && !each.gain);
  const notSplit = holdings.filter((each) => each.needs && each.gain);
  return (
    <div className="flex flex-col gap-1 text-xs text-muted">
      {margin !== undefined && <p>The line on a bar is your target. A holding more than {percentText(margin)} points off it is coloured.</p>}
      {noGain.length > 0 && (
        <p>
          {gain ? "Not in the gain" : "To see gains, edit in an average cost"}: {costsNeeded(noGain)}.
        </p>
      )}
      {notSplit.length > 0 && <p>To split the gain into price and currency, edit in an average cost: {costsNeeded(notSplit)}.</p>}
      {holdings.map(
        ({ symbol, quote, own }) =>
          !quote &&
          own && (
            <p key={symbol}>
              Yahoo has no price for {own.name ?? symbol}, so it counts at yours: {formatPrice(own.price)} {own.currency} on {own.date}. Edit it to give a newer one.
            </p>
          ),
      )}
      {holdings.map(
        ({ symbol, quote }) =>
          quote?.type === "MUTUALFUND" &&
          quote.time !== undefined &&
          localDate(new Date(quote.time * 1000)) !== localDate(new Date()) && (
            <p key={symbol}>
              {quote.name} is at its price of {localDate(new Date(quote.time * 1000))}: a fund has one price a day, and Yahoo can be some days behind.
            </p>
          ),
      )}
      <details>
        <summary className={SUMMARY}>About these figures</summary>
        <p>Today counts moves in share prices and exchange rates since yesterday. A market that hasn&apos;t opened yet today counts as no move.</p>
        <p>
          Avg cost is for one share, in the currency it&apos;s quoted in. A foreign share&apos;s cost in {base} as well splits its gain: from price is what it would be had the exchange rate stood still, and from currency is the rest. Dividends aren&apos;t counted.
        </p>
      </details>
    </div>
  );
}
