"use client";

import { type Line, splitMoney } from "@/lib/allocate";
import { type Command, tickerCommand } from "@/lib/commands";
import { ZONES } from "@/lib/dca";
import { formatFraction, formatInteger } from "@/lib/format";
import { type Portfolio, readAmount, type ValuedPortfolio } from "@/lib/portfolio";
import { percentText } from "@/lib/targets";
import { useMakeups } from "./PortfolioExposure";
import { FIELD, formatShares } from "./portfolioLook";
import { StockName } from "./StockName";
import { Table } from "./Table";
import { useGrades } from "./usePortfolio";

interface MoneyProps {
  portfolio: Portfolio;
  valued: ValuedPortfolio;
  label: (symbol: string) => string;
  /** What each holding is called in full. */
  names: ReadonlyMap<string, string | undefined>;
  /** The amount as typed, kept by PORT so another view doesn't lose it. */
  typed: string;
  onType: (typed: string) => void;
  onOpen: (command: Command) => void;
}

/** This month's money, split over the holdings by your targets, your limits and their DCA zones. */
export function PortfolioMoney({ portfolio, valued, label, names, typed, onType, onOpen }: MoneyProps) {
  const { base, rules } = portfolio;
  const aimed = valued.holdings.filter(({ target }) => target !== undefined);
  const makeups = useMakeups(valued.holdings.map(({ symbol }) => symbol));
  const grades = useGrades(aimed.map(({ symbol }) => symbol));
  if (aimed.length === 0) return <p className="text-muted">Set targets first: in Targets, type the share you want each holding to be. New money goes to the ones below theirs.</p>;

  const limited = Object.keys(rules?.sectors ?? {}).length > 0;
  const error = grades.error ?? (limited ? makeups.error : null);
  const waiting = grades.isPending || (limited && makeups.loading);
  const failed = [...new Set([...(grades.data?.failed ?? []), ...(limited ? makeups.failed : [])])];
  const amount = typed.trim() ? readAmount(typed, "the amount") : undefined;
  const split = amount?.ok && grades.data ? splitMoney(amount.value, valued, makeups.makeups, rules, new Map(grades.data.grades.map((each) => [each.symbol, each]))) : undefined;
  const weightOf = (symbol?: string) => aimed.find((each) => each.symbol === symbol)?.weight;
  const unpriced = aimed.filter(({ value }) => value === undefined);

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center gap-2">
        <span className="text-muted">Amount to put in, {base}</span>
        <input value={typed} onChange={(e) => onType(e.target.value)} placeholder="5000" inputMode="decimal" autoComplete="off" className={`${FIELD} w-28 text-right`} />
      </label>
      {amount && !amount.ok && (
        <p role="alert" className="text-warn">
          {amount.error}
        </p>
      )}
      {error ? (
        <p role="alert" className="text-warn">
          Couldn&apos;t load what the split needs: {error.message}
        </p>
      ) : (
        waiting && (
          <p role="status" className="text-muted">
            Loading each holding&apos;s DCA zone…
          </p>
        )
      )}
      {failed.length > 0 && (
        <p role="status" className="text-warn">
          Yahoo didn&apos;t answer for {failed.map(label).join(", ")}, so {failed.length === 1 ? "its" : "their"} zone or sector isn&apos;t counted. Reload to try again.
        </p>
      )}
      {split && amount?.ok && !error && !waiting && (
        <Table<Partial<Line> & { amount: number }>
          label="How it's split"
          rows={split.lines}
          last={[{ amount: split.left }]}
          id={({ symbol = "" }) => symbol}
          open={({ symbol }) => (symbol ? () => onOpen(tickerCommand(symbol)) : undefined)}
          columns={[
            {
              id: "name",
              title: "Holding",
              left: true,
              className: "max-w-32 @2xl:max-w-64",
              value: ({ symbol = "" }) => names.get(symbol) ?? symbol,
              cell: ({ symbol }) => (symbol ? <StockName symbol={symbol} name={names.get(symbol)} onOpen={onOpen} /> : "Left as cash"),
            },
            { id: "amount", title: base, value: ({ amount: gets }) => gets, cell: ({ symbol, amount: gets }) => <span className={gets > 0 || !symbol ? "font-semibold" : "text-muted"}>{formatInteger(gets)}</span> },
            {
              id: "shares",
              title: "Shares",
              value: ({ shares }) => shares || undefined,
              cell: ({ shares }) => shares !== undefined && <span className="text-muted">{shares > 0 ? formatShares(Number(shares.toPrecision(3))) : "—"}</span>,
            },
            { id: "now", title: "Now", show: "hidden @2xl:table-cell", value: ({ symbol }) => weightOf(symbol), cell: ({ symbol }) => symbol && formatFraction(weightOf(symbol) ?? 0) },
            { id: "after", title: "After", show: "hidden @2xl:table-cell", value: ({ after }) => after, cell: ({ after }) => after !== undefined && formatFraction(after) },
            { id: "target", title: "Target", show: "hidden @2xl:table-cell", value: ({ target }) => target, cell: ({ target }) => target !== undefined && `${percentText(target)}%` },
            {
              id: "why",
              title: "Why",
              left: true,
              className: "whitespace-normal text-muted",
              cell: (line) => (isLine(line) ? reason(line, base) : `of ${formatInteger(amount.value)}`),
            },
          ]}
        />
      )}
      <div className="flex max-w-[80ch] flex-col gap-2">
        <h2 className="font-semibold">How it&apos;s split, by your own rules</h2>
        <ol className="flex list-decimal flex-col gap-1 pl-5 marker:text-muted">
          <li>Only holdings below their target get money. The gap is counted with the new money in the total.</li>
          <li>Each one&apos;s share is its gap times its DCA zone this month: 2X counts double, and a trim zone gets nothing. One DCA can&apos;t grade counts as 1X.</li>
          <li>No holding goes past its target, and no sector or currency past its limit. One that&apos;s over already only gets what brings its share down.</li>
          <li>What&apos;s left stays as cash.</li>
        </ol>
        {unpriced.length > 0 && <p className="text-muted">Without a price, so not in the split: {unpriced.map(({ symbol }) => label(symbol)).join(", ")}.</p>}
        <p className="text-xs text-muted">It&apos;s the result of your rules, not advice, and FinTerminal places no order. Fees aren&apos;t counted.</p>
      </div>
    </div>
  );
}

const isLine = (row: Partial<Line>): row is Line => row.symbol !== undefined;

/** Why a holding gets what it gets. */
function reason({ short, zone, graded, stop, amount }: Line, base: string): string {
  if (short <= 0) return "At its target or over it.";
  const { label, multiple } = ZONES[zone];
  const gap = `${formatInteger(short)} ${base} short`;
  if (multiple === 0) return `${gap}, but in a ${label.toLowerCase()} zone, which buys nothing.`;
  const at = `${gap}, at ${graded ? label : "1X, as DCA can't grade it"}`;
  if (stop?.by === "limit") return amount > 0 ? `${at}. Stopped by your ${stop.name} limit.` : `${gap}, but ${stop.name} is at its limit.`;
  return stop ? `${at}. Filled to its target.` : `${at}.`;
}
