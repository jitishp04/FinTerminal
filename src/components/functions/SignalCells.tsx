// What the Signals tab's two tables share.
import { LONG } from "@/lib/algorithms";
import { formatChange, formatPercent } from "@/lib/format";
import type { Settings } from "@/lib/playground";
import { floorSays, type StockSignal, waitSays } from "@/lib/ruleSignals";
import { type Act, whenSays } from "@/lib/signalActs";
import { toneOf } from "./Move";

/** A fraction as a signed percentage: "-1.7%". Adding 0 takes the minus off a -0. */
export const change = (share: number, digits = 1) => `${formatChange(Number((100 * share).toFixed(digits)) + 0, digits)}%`;

const LOOKS: Record<Act, string> = {
  Buy: "border-foreground bg-foreground text-background",
  Sell: "border-foreground",
  Hold: "border-transparent",
  Wait: "border-transparent font-normal text-muted",
};

/** The signal. The two to act on stand out, and not by a colour, as green and red are for prices. */
export const ActMark = ({ act }: { act: Act }) => <span className={`inline-block w-12 rounded-sm border text-center font-semibold ${LOOKS[act]}`}>{act}</span>;

/** Where the words need more. */
const WHY: Partial<Record<StockSignal["stands"], string>> = {
  spent: "It sold after the days you set, and doesn't buy the same fall twice",
  near: `A close low enough to buy would also be under its ${LONG}-day average, so none can`,
  fades: "A close low enough to buy would leave it up less in a year than your rule asks, so none can",
};

/** When to act on a stock, or what its signal waits for. */
export function When({ signal, rule, now }: { signal: StockSignal; rule: Settings; now: Date }) {
  const { mine, stands, trade } = signal;
  return (
    <span title={mine ? undefined : (WHY[stands] ?? floorSays(signal, rule) ?? waitSays(signal))}>
      {whenSays(signal, now)}
      {trade && !mine && (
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
