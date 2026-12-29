import { useState } from "react";
import { type Command, tickerCommand } from "@/lib/commands";
import { formatPrice } from "@/lib/format";
import { closesSay, floorSays, type SignalList } from "@/lib/ruleSignals";
import { actOf } from "@/lib/signalActs";
import { type Find, type Finds, findsSay, hasToFall, toAdd } from "@/lib/signalFinder";
import { MAX_QUOTE_SYMBOLS } from "@/lib/types";
import { BUTTON } from "./portfolioLook";
import { ActMark, change, Distance, When } from "./SignalCells";
import { SourceError } from "./SourceError";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";
import { useFinds } from "./useSignalList";

/** How many it shows at first, and how many it adds at once. */
const SHOWN = 12;
const ADDED = 10;

const LINK = "text-link hover:underline focus-visible:outline focus-visible:outline-accent";

interface SignalFinderProps {
  list: SignalList;
  /** The list once its rule has stopped moving. */
  rested: SignalList;
  /** What you've logged and still own. */
  owned: string[];
  now: Date;
  onChange: (list: SignalList) => void;
  onOpen: (command: Command) => void;
}

/** The S&P 500's stocks that make money and fit your rule, the nearest to a buy first, to add to your list. */
export function SignalFinder({ list, rested, owned, now, onChange, onOpen }: SignalFinderProps) {
  const { data, error, isPlaceholderData } = useFinds(rested);
  if (!data) {
    return error ? (
      <SourceError error={error} />
    ) : (
      <div role="status">
        <p className="text-xl font-semibold tracking-tight">Looking through the S&amp;P 500…</p>
        <p className="text-xs text-muted">It reads three years of prices for each stock that could fit your rule. The first time takes about ten seconds.</p>
      </div>
    );
  }
  return (
    // Until the new rule's stocks are in, the last one's stay, dimmed if it takes a while.
    <div aria-busy={isPlaceholderData} className={`flex flex-col gap-4 ${isPlaceholderData ? "opacity-50 transition-opacity delay-300" : ""}`}>
      <div role="status">
        <p className="text-xl font-semibold tracking-tight">{findsSay(data, owned, now)}</p>
        <p className="text-xs text-muted">{isPlaceholderData ? "Looking again, by the rule as it is now…" : <About finds={data} />}</p>
      </div>
      {error && <SourceError error={error} />}
      {data.stocks.length > 0 && <Stocks stocks={data.stocks} list={list} owned={owned} now={now} onChange={onChange} onOpen={onOpen} />}
    </div>
  );
}

function About({ finds: { stocks, failed } }: { finds: Finds }) {
  return (
    <>
      {stocks.length > 0 && `${closesSay(stocks)}. `}
      It keeps to companies in the S&amp;P 500 that made money in the last year and are expected to in the next.
      {failed > 0 && <span className="text-warn"> Yahoo didn&apos;t answer for {failed}.</span>}
    </>
  );
}

function Stocks({ stocks, list, owned, now, onChange, onOpen }: Omit<SignalFinderProps, "rested"> & { stocks: Find[] }) {
  const [all, setAll] = useState(false);
  const { symbols, rule } = list;
  const room = MAX_QUOTE_SYMBOLS - symbols.length;
  const nearest = toAdd(stocks, symbols).slice(0, Math.min(ADDED, room));
  const some = stocks.some(({ symbol }) => symbols.includes(symbol));
  /** What stands in for a price to buy under, where there's none. */
  const says = (find: Find) => {
    if (owned.includes(find.symbol)) return "You own it";
    return (
      <>
        {actOf(find, now) === "Buy" && <ActMark act="Buy" />} <When signal={find} rule={rule} now={now} />
      </>
    );
  };
  return (
    <>
      <div className="@container [--edge:0px] @4xl:[&_thead]:-top-(--pad)">
        <Table<Find>
          label="Stocks that fit your rule"
          rows={all ? stocks : stocks.slice(0, SHOWN)}
          id={({ symbol }) => symbol}
          open={({ symbol }) => () => onOpen(tickerCommand(symbol))}
          columns={[
            {
              id: "name",
              title: "Stock",
              left: true,
              className: NAME,
              value: ({ name, symbol }) => name ?? symbol,
              cell: (find) => (
                <>
                  <StockName symbol={find.symbol} name={find.name} onOpen={onOpen} />
                  {find.buysUnder === undefined && <span className="block text-xs whitespace-normal @lg:hidden">{says(find)}</span>}
                </>
              ),
            },
            { id: "up", title: "Up in a year", about: "Dividends counted, over 252 trading days, as your rule has it", show: "hidden @lg:table-cell", value: ({ up }) => up, cell: ({ up }) => change(up, 0) },
            { id: "close", title: "Last close", show: "hidden @2xl:table-cell", value: ({ close }) => close, cell: ({ close }) => formatPrice(close) },
            {
              id: "swings",
              title: "From its average",
              about: "The dot is the last close, and the line is the average, where the rule sells. It buys in the shaded end.",
              show: "hidden @5xl:table-cell",
              left: true,
              value: ({ swings }) => swings,
              cell: ({ swings }) => swings !== undefined && <Distance swings={swings} buysAt={-rule.swings} />,
            },
            {
              id: "under",
              title: "Buys under",
              about: "A close under this price makes the rule buy at the close after",
              cell: (find) =>
                find.buysUnder === undefined ? (
                  <>
                    <span className="text-muted @lg:hidden">—</span>
                    <span className="hidden @lg:inline">{says(find)}</span>
                  </>
                ) : (
                  <span title={floorSays(find, rule)}>{formatPrice(find.buysUnder)}</span>
                ),
            },
            { id: "fall", title: "Has to fall", about: "How far that is from the last close", value: hasToFall, cell: (find) => (find.buysUnder === undefined ? <span className="text-muted">—</span> : change(hasToFall(find)!)) },
            {
              id: "add",
              title: "On your list",
              untitled: true,
              className: "w-px",
              cell: ({ symbol }) => {
                const on = symbols.includes(symbol);
                return (
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={`${symbol} on your list`}
                    title={on ? "Take it off your list" : room > 0 ? "Add it to your list" : `Your list is full: it holds ${MAX_QUOTE_SYMBOLS}`}
                    disabled={!on && room <= 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange({ ...list, symbols: on ? symbols.filter((each) => each !== symbol) : [...symbols, symbol] });
                    }}
                    className={`${BUTTON} w-14 disabled:opacity-50 ${on ? "" : "text-link!"}`}
                  >
                    {on ? "Added" : "Add"}
                  </button>
                );
              },
            },
          ]}
        />
      </div>
      <p className="flex flex-wrap gap-x-6 gap-y-1">
        {nearest.length > 1 && (
          <button type="button" onClick={() => onChange({ ...list, symbols: [...symbols, ...nearest.map(({ symbol }) => symbol)] })} className={LINK}>
            {some ? `Add the next ${nearest.length} to your list` : `Add the ${nearest.length} nearest to your list`}
          </button>
        )}
        {stocks.length > SHOWN && (
          <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={LINK}>
            {all ? `Show the ${SHOWN} nearest` : `Show all ${stocks.length}`}
          </button>
        )}
      </p>
    </>
  );
}
