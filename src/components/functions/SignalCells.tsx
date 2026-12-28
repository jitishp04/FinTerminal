// What the Signals tab's two tables share.
import { LONG } from "@/lib/algorithms";
import { formatChange, formatPercent } from "@/lib/format";
import { isNew, standsSays, type StockSignal } from "@/lib/ruleSignals";
import { toneOf } from "./Move";

/** A fraction as a signed percentage: "-1.7%". Adding 0 takes the minus off a -0. */
export const change = (share: number, digits = 1) => `${formatChange(Number((100 * share).toFixed(digits)) + 0, digits)}%`;

/** Where the words need more. */
const WHY: Partial<Record<StockSignal["stands"], string>> = {
  spent: "It sold after the days you set, and doesn't buy the same fall twice",
  near: `A close low enough to buy would also be under its ${LONG}-day average, so none can`,
  fades: "A close low enough to buy would leave it up less in a year than your rule asks, so none can",
};

/** What the rule has done on a stock, or why it hasn't. */
export function Stands({ signal }: { signal: StockSignal }) {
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
export function Distance({ swings, buysAt }: { swings: number; buysAt: number }) {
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
