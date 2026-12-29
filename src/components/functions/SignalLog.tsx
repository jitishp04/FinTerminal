import { useEffect, useRef, useState } from "react";
import { localDate } from "@/lib/changes";
import { priceDecimals } from "@/lib/format";
import { called, type StockSignal } from "@/lib/ruleSignals";
import { logBuy, logSale, type LoggedTrade } from "@/lib/signalTrades";
import { BUTTON, FIELD, PRIMARY } from "./portfolioLook";
import type { useSignalTrades } from "./useSignalList";

interface LogFormProps {
  signal: StockSignal;
  /** The one you've logged and still own: the form is for its sale. */
  trade?: LoggedTrade;
  trades: LoggedTrade[];
  /** What a buy logged now costs, as a fraction. */
  cost: number;
  save: ReturnType<typeof useSignalTrades>["save"];
  onRemove: (trade: LoggedTrade) => void;
  onClose: () => void;
}

/** Under a stock's row: the day and the price of what you did with your broker. The log changes nothing there. */
export function LogForm({ signal, trade, trades, cost, save, onRemove, onClose }: LogFormProps) {
  const today = localDate(new Date());
  const [typed, setTyped] = useState({ date: today, price: signal.close.toFixed(priceDecimals(signal.close)), cost: (100 * cost).toFixed(2) });
  const [invalid, setInvalid] = useState<string>();
  const price = useRef<HTMLInputElement>(null);
  useEffect(() => price.current?.select(), []);

  const name = called(signal);
  const type = (change: Partial<typeof typed>) => {
    setInvalid(undefined);
    setTyped({ ...typed, ...change });
  };
  const error = invalid ?? save.error?.message;
  return (
    <form
      aria-label={trade ? `Log your sale of ${name}` : `Log your buy of ${name}`}
      onSubmit={(e) => {
        e.preventDefault();
        const logged = trade ? logSale(trades, signal.symbol, typed, today, signal.mine?.price) : logBuy(trades, signal, typed, today);
        if (logged.ok) save.mutate(logged.trades, { onSuccess: onClose });
        else setInvalid(logged.error);
      }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="flex flex-wrap items-end gap-x-4 gap-y-2 pb-2"
    >
      <label className="flex flex-col text-xs text-muted">
        {trade ? "Sold on" : "Bought on"}
        <input type="date" required max={today} min={trade?.bought} value={typed.date} onChange={(e) => type({ date: e.target.value })} className={`${FIELD} text-sm text-foreground`} />
      </label>
      <label className="flex flex-col text-xs text-muted">
        Price of a share
        <input ref={price} inputMode="decimal" autoComplete="off" value={typed.price} onChange={(e) => type({ price: e.target.value })} className={`${FIELD} w-28 text-sm text-foreground`} />
      </label>
      {!trade && (
        <label title="The broker's fee and any currency exchange, for the buy, and the same again for the sale" className="flex flex-col text-xs text-muted">
          Cost each way, %
          <input inputMode="decimal" autoComplete="off" value={typed.cost} onChange={(e) => type({ cost: e.target.value })} className={`${FIELD} w-24 text-sm text-foreground`} />
        </label>
      )}
      <span className="flex gap-2">
        <button type="submit" disabled={save.isPending} className={PRIMARY}>
          {trade ? "Log the sale" : "Log the buy"}
        </button>
        <button type="button" onClick={onClose} className={BUTTON}>
          Cancel
        </button>
      </span>
      {trade && (
        <button type="button" disabled={save.isPending} onClick={() => onRemove(trade)} className="text-xs text-link hover:underline focus-visible:outline focus-visible:outline-accent">
          Logged by mistake? Take the buy out
        </button>
      )}
      {error && (
        <p role="alert" className="basis-full text-xs text-warn">
          {error}
        </p>
      )}
    </form>
  );
}
