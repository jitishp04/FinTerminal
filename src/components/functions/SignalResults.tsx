import type { Command } from "@/lib/commands";
import { formatInteger, formatPrice } from "@/lib/format";
import { recordSays } from "@/lib/pastTrades";
import { shortDay } from "@/lib/signalActs";
import { finishedOf, isOpen, type LoggedTrade, myRecord } from "@/lib/signalTrades";
import { toneOf } from "./Move";
import { BUTTON, SUMMARY } from "./portfolioLook";
import { change } from "./SignalCells";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";

interface Figure {
  figure: string;
  what: string;
}

/** Some figures in a row, and what they're worth in words. */
export const Figures = ({ label, figures, says }: { label: string; figures: Figure[]; says: string }) => (
  <section aria-label={label} className="flex flex-wrap items-center justify-between gap-x-10 gap-y-2 border-y border-border py-2">
    <dl className="flex flex-wrap gap-x-8 gap-y-2">
      {figures.map(({ figure, what }) => (
        <div key={what} className="flex flex-col-reverse">
          <dt className="text-xs text-muted">{what}</dt>
          <dd className="text-lg leading-tight font-semibold">{figure}</dd>
        </div>
      ))}
    </dl>
    <p className="max-w-[46ch] text-xs">{says}</p>
  </section>
);

interface ResultsProps {
  trades: LoggedTrade[];
  /** The S&P 500's closes on their days, once they're in. */
  index?: Record<string, number>;
}

/** How many places you've used, and how the trades you finished did beside the S&P 500. */
export function MyResults({ trades, index, places }: ResultsProps & { places: number }) {
  const open = trades.filter(isOpen).length;
  const finished = finishedOf(trades, index);
  const record = myRecord(finished);
  const full = open >= places ? `Every place is used, so a new buy has to wait for a sale. ` : "";
  return (
    <Figures
      label="Your trades"
      figures={[
        { figure: `${open} of ${places}`, what: "places used" },
        ...(finished.length > 0 ? [{ figure: formatInteger(finished.length), what: finished.length === 1 ? "trade you finished" : "trades you finished" }] : []),
        ...(record ? [{ figure: change(record.gain), what: "a trade, after costs" }, { figure: change(record.gain - record.over), what: "the S&P 500 over the same days" }] : []),
      ]}
      says={full + (finished.length === 0 ? "Once you log a sale, how it did shows here, beside the S&P 500 over the same days." : record ? recordSays(record, "They", "the S&P 500 over the same days") : "")}
    />
  );
}

interface FinishedProps extends ResultsProps {
  now: Date;
  busy: boolean;
  onRemove: (trade: LoggedTrade) => void;
  onOpen: (command: Command) => void;
}

/** Each trade you finished, the latest sale first. Closed until you open it. */
export function FinishedTrades({ trades, index, now, busy, onRemove, onOpen }: FinishedProps) {
  const finished = finishedOf(trades, index);
  if (finished.length === 0) return null;
  const none = <span className="text-muted">—</span>;
  return (
    <details>
      <summary className={SUMMARY}>{finished.length === 1 ? "The trade you finished" : `The ${finished.length} trades you finished`}</summary>
      <div className="@container mt-2 [--edge:0px]">
        <Table
          label="Trades you finished"
          rows={finished}
          id={({ trade }) => `${trade.symbol} ${trades.indexOf(trade)}`}
          columns={[
            {
              id: "name",
              title: "Stock",
              left: true,
              className: NAME,
              value: ({ trade }) => trade.name ?? trade.symbol,
              cell: ({ trade: { symbol, name, bought, price, sold, soldFor } }) => (
                <>
                  <StockName symbol={symbol} name={name} onOpen={onOpen} />
                  <span className="block text-xs whitespace-normal text-muted @xl:hidden">
                    {shortDay(bought, now)} at {formatPrice(price)}, to {shortDay(sold!, now)} at {formatPrice(soldFor!)}
                  </span>
                </>
              ),
            },
            { id: "bought", title: "Bought", left: true, show: "hidden @xl:table-cell", value: ({ trade }) => trade.bought, cell: ({ trade }) => `${shortDay(trade.bought, now)} at ${formatPrice(trade.price)}` },
            { id: "sold", title: "Sold", left: true, show: "hidden @xl:table-cell", value: ({ trade }) => trade.sold, cell: ({ trade }) => `${shortDay(trade.sold!, now)} at ${formatPrice(trade.soldFor!)}` },
            { id: "gain", title: "You made", about: "After the cost of the buy and the sale, dividends left out", value: ({ gain }) => gain, cell: ({ gain }) => <span className={toneOf(gain)}>{change(gain)}</span> },
            { id: "index", title: "S&P 500", about: "Over the same days, dividends left out", value: ({ index }) => index, cell: ({ index }) => (index === undefined ? none : change(index)) },
            {
              id: "remove",
              title: "Remove",
              untitled: true,
              className: "w-px",
              cell: ({ trade }) => (
                <button type="button" disabled={busy} onClick={() => onRemove(trade)} aria-label={`Remove the trade in ${trade.symbol} bought ${trade.bought}`} title="Take this trade out of your log" className={BUTTON}>
                  ×
                </button>
              ),
            },
          ]}
        />
      </div>
    </details>
  );
}
