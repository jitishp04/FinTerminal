"use client";

import { useQuery } from "@tanstack/react-query";
import { type Grade, type Line, splitMoney } from "@/lib/allocate";
import { ZONES } from "@/lib/dca";
import { fetchApi } from "@/lib/fetchApi";
import { formatFraction, formatInteger } from "@/lib/format";
import { type Portfolio, readAmount, type ValuedPortfolio } from "@/lib/portfolio";
import { percentText } from "@/lib/targets";
import { useMakeups } from "./PortfolioExposure";
import { FIELD, formatShares } from "./portfolioLook";

interface MoneyProps {
  portfolio: Portfolio;
  valued: ValuedPortfolio;
  label: (symbol: string) => string;
  /** The amount as typed, kept by PORT so another view doesn't lose it. */
  typed: string;
  onType: (typed: string) => void;
}

/** This month's money, split over the holdings by your targets, your limits and their DCA zones. */
export function PortfolioMoney({ portfolio, valued, label, typed, onType }: MoneyProps) {
  const { base, rules } = portfolio;
  const aimed = valued.holdings.filter(({ target }) => target !== undefined);
  const symbols = aimed.map(({ symbol }) => symbol).sort();
  const makeups = useMakeups(valued.holdings.map(({ symbol }) => symbol));
  const grades = useQuery({
    queryKey: ["grades", symbols],
    queryFn: () => fetchApi<{ grades: (Grade & { symbol: string })[]; failed: string[] }>(`/api/grades?symbols=${symbols.map(encodeURIComponent).join(",")}`),
    enabled: symbols.length > 0,
    staleTime: 60 * 60_000,
  });
  if (aimed.length === 0) return <p className="text-muted">Set targets first: in Targets, type the share you want each holding to be. New money goes to the ones below theirs.</p>;

  const limited = Object.keys(rules?.sectors ?? {}).length > 0;
  const error = grades.error ?? (limited ? makeups.error : null);
  const waiting = grades.isPending || (limited && makeups.loading);
  const failed = [...new Set([...(grades.data?.failed ?? []), ...(limited ? makeups.failed : [])])];
  const amount = typed.trim() ? readAmount(typed, "the amount") : undefined;
  const split = amount?.ok && grades.data ? splitMoney(amount.value, valued, makeups.makeups, rules, new Map(grades.data.grades.map((each) => [each.symbol, each]))) : undefined;
  const unpriced = aimed.filter(({ value }) => value === undefined);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2">
        Amount to put in, {base}
        <input value={typed} onChange={(e) => onType(e.target.value)} placeholder="5000" inputMode="decimal" autoComplete="off" className={`${FIELD} w-28`} />
      </label>
      {amount && !amount.ok && (
        <p role="alert" className="text-down">
          {amount.error}
        </p>
      )}
      {error ? (
        <p role="alert" className="text-down">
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
        <table className="w-full text-right [&_td]:py-(--row) [&_td]:pl-2 [&_td:first-child]:pl-0 [&_th]:py-(--row) [&_th]:pl-2 [&_th]:font-normal [&_th:first-child]:pl-0">
          <thead className="text-xs text-muted">
            <tr className="border-b border-border">
              <th scope="col" className="text-left">
                Holding
              </th>
              <th scope="col">{base}</th>
              <th scope="col">Shares</th>
              <th scope="col" className="hidden @2xl:table-cell">
                Now
              </th>
              <th scope="col" className="hidden @2xl:table-cell">
                After
              </th>
              <th scope="col" className="hidden @2xl:table-cell">
                Target
              </th>
              <th scope="col" className="text-left">
                Why
              </th>
            </tr>
          </thead>
          <tbody>
            {split.lines.map((line) => (
              <tr key={line.symbol} className="align-baseline hover:bg-hover">
                <td title={line.symbol} className="max-w-24 truncate text-left @2xl:max-w-40">
                  {label(line.symbol)}
                </td>
                <td className={line.amount > 0 ? "font-semibold" : "text-muted"}>{formatInteger(line.amount)}</td>
                <td className="text-muted">{line.amount > 0 ? formatShares(Number(line.shares.toPrecision(3))) : "—"}</td>
                <td className="hidden @2xl:table-cell">{formatFraction(aimed.find(({ symbol }) => symbol === line.symbol)?.weight ?? 0)}</td>
                <td className="hidden @2xl:table-cell">{formatFraction(line.after)}</td>
                <td className="hidden @2xl:table-cell">{percentText(line.target)}%</td>
                <td className="text-left text-xs text-muted">{reason(line, base)}</td>
              </tr>
            ))}
            <tr className="border-t border-border">
              <td className="text-left">Left as cash</td>
              <td className="font-semibold">{formatInteger(split.left)}</td>
              <td />
              <td className="hidden @2xl:table-cell" />
              <td className="hidden @2xl:table-cell" />
              <td className="hidden @2xl:table-cell" />
              <td className="text-left text-xs text-muted">of {formatInteger(amount.value)}</td>
            </tr>
          </tbody>
        </table>
      )}
      <div className="flex flex-col gap-1 text-xs text-muted">
        <p>How it&apos;s split, by your own rules:</p>
        <ol className="list-decimal pl-5">
          <li>Only holdings below their target get money. The gap is counted with the new money in the total.</li>
          <li>Each one&apos;s share is its gap times its DCA zone this month: 2X counts double, and a trim zone gets nothing. One DCA can&apos;t grade counts as 1X.</li>
          <li>No holding goes past its target, and no sector or currency past its limit. One that&apos;s over already only gets what brings its share down.</li>
          <li>What&apos;s left stays as cash.</li>
        </ol>
        {unpriced.length > 0 && <p>Without a price, so not in the split: {unpriced.map(({ symbol }) => label(symbol)).join(", ")}.</p>}
        <p>It&apos;s the result of your rules, not advice, and FinTerminal places no order. Fees aren&apos;t counted.</p>
      </div>
    </div>
  );
}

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
