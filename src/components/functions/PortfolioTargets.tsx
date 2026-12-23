"use client";

import { useState } from "react";
import type { Command } from "@/lib/commands";
import { exposure, UNKNOWN } from "@/lib/exposure";
import { formatChange, formatFraction } from "@/lib/format";
import type { Portfolio, ValuedPortfolio } from "@/lib/portfolio";
import { driftOf, type LimitRow, percentText, putRules, targeted, type TargetRow, type TypedRules, typedRules } from "@/lib/targets";
import { useMakeups } from "./PortfolioExposure";
import { BUTTON, FIELD, PRIMARY } from "./portfolioLook";
import { StockName } from "./StockName";
import { NAME, Table } from "./Table";

interface TargetsProps {
  portfolio: Portfolio;
  valued: ValuedPortfolio;
  label: (symbol: string) => string;
  /** What each holding is called in full. */
  names: ReadonlyMap<string, string | undefined>;
  /** What's been typed and not saved, kept by PORT so another view doesn't lose it. */
  typed: TypedRules | null;
  onType: (typed: TypedRules | null) => void;
  busy: boolean;
  onSave: (portfolio: Portfolio) => void;
  onOpen: (command: Command) => void;
}

/** Your targets for holdings and limits for sectors and currencies, and how far off each is. */
export function PortfolioTargets({ portfolio, valued, label, names, typed, onType, busy, onSave, onOpen }: TargetsProps) {
  const [invalid, setInvalid] = useState<string | null>(null);
  const { makeups, failed, error, loading } = useMakeups(valued.holdings.map(({ symbol }) => symbol));
  const split = exposure(valued, makeups);
  const { holdings, sectors, currencies } = driftOf(valued, split, portfolio.rules);
  const boxes = typed ?? typedRules(portfolio);
  const { base } = portfolio;
  const sum = targeted(portfolio.holdings);
  const unknown = split.sectors.find(({ name }) => name === UNKNOWN)?.weight ?? 0;

  function type(change: Partial<TypedRules>) {
    setInvalid(null);
    onType({ ...boxes, ...change });
  }
  return (
    <form
      aria-label="Targets and limits"
      onSubmit={(e) => {
        e.preventDefault();
        const put = putRules(portfolio, boxes);
        if (put.ok) onSave(put.portfolio);
        else setInvalid(put.error);
      }}
      className="flex flex-col gap-4"
    >
      <Summary holdings={holdings} sectors={loading ? [] : sectors} currencies={currencies} label={label} set={sum > 0 || holdings.some(({ target }) => target !== undefined) || [...sectors, ...currencies].some(({ limit }) => limit !== undefined)} />
      {error && (
        <p role="alert" className="text-warn">
          Couldn&apos;t load the sectors, so their limits aren&apos;t checked: {error.message}
        </p>
      )}
      {failed.length > 0 && (
        <p role="status" className="text-warn">
          Yahoo didn&apos;t answer for {failed.map(label).join(", ")}, so {failed.length === 1 ? "it isn't" : "they aren't"} in any sector here.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label>
          Mark a holding more than <Percent name="The margin" value={boxes.margin} onChange={(margin) => type({ margin })} /> points off its target
        </label>
        <button type="submit" disabled={busy || !typed} className={PRIMARY}>
          Save targets
        </button>
        {typed && (
          <button
            type="button"
            onClick={() => {
              setInvalid(null);
              onType(null);
            }}
            className={BUTTON}
          >
            Cancel
          </button>
        )}
      </div>
      {invalid && (
        <p role="alert" className="text-warn">
          {invalid}
        </p>
      )}
      <div className="grid gap-x-10 gap-y-5 @4xl:grid-cols-[3fr_2fr] *:@container *:min-w-0">
        <div>
          <Table
            label="Holdings"
            rows={holdings}
            id={({ symbol }) => symbol}
            columns={[
              { id: "name", title: "Holding", left: true, className: NAME, value: ({ symbol }) => names.get(symbol) ?? symbol, cell: ({ symbol }) => <StockName symbol={symbol} name={names.get(symbol)} onOpen={onOpen} /> },
              { id: "now", title: "Now", value: ({ weight }) => weight, cell: ({ weight }) => (weight === undefined ? "no price" : formatFraction(weight)) },
              {
                id: "target",
                title: "Target %",
                // By what's saved, so that the rows don't move while you type.
                value: ({ target }) => target,
                cell: ({ symbol }) => <Percent name={`Target for ${label(symbol)}`} value={boxes.holdings[symbol] ?? ""} onChange={(text) => type({ holdings: { ...boxes.holdings, [symbol]: text } })} />,
              },
              { id: "gap", title: "Gap", value: ({ gap }) => gap, cell: ({ gap }) => (gap === undefined ? NONE : points(gap)) },
              { id: "amount", title: `Gap, ${base}`, show: "hidden @md:table-cell", value: ({ amount }) => amount, cell: ({ amount }) => (amount === undefined ? NONE : formatChange(Math.round(amount), 0)) },
              {
                id: "mark",
                title: "Mark",
                untitled: true,
                cell: ({ mark, target, weight }) => <span className={mark ? "text-warn" : "text-muted"}>{mark === "above" ? "Above" : mark === "below" ? "Below" : target !== undefined && weight !== undefined ? "On target" : ""}</span>,
              },
            ]}
          />
        </div>
        <div className="flex flex-col gap-5">
          {loading ? (
            <p role="status" className="text-muted">
              Loading sectors…
            </p>
          ) : (
            <Limits title="Sector" rows={sectors} base={base} boxes={boxes.sectors} onType={(limits) => type({ sectors: limits })} />
          )}
          <Limits title="Currency" rows={currencies} base={base} boxes={boxes.currencies} onType={(limits) => type({ currencies: limits })} />
        </div>
      </div>
      <div className="flex flex-col gap-1 text-xs text-muted">
        {sum > 0 && (
          <p>
            Your targets add up to {percentText(sum)}%.{sum < 1 && ` The other ${percentText(1 - sum)}% is for cash, and for holdings without one.`}
          </p>
        )}
        <p>Weights are of the whole portfolio, cash included. A gap is in percentage points, and in {base} at today&apos;s total: with a plus, what the holding is short of its target, and with a minus, what it&apos;s over by.</p>
        {!loading && unknown > 0 && <p>{formatFraction(unknown)} of the portfolio has no known sector, so a sector can be larger than it shows.</p>}
        <p>These are your own rules, worked out for you. They aren&apos;t advice, and FinTerminal never places an order.</p>
      </div>
    </form>
  );
}

const NONE = <span className="text-muted">—</span>;

/** 0.031 as "+3.1": percentage points, which a "%" would confuse with a percentage of the weight. */
const points = (fraction: number) => formatChange(100 * fraction, 1);

/** What's off, in words. */
function Summary({ holdings, sectors, currencies, label, set }: { holdings: TargetRow[]; sectors: LimitRow[]; currencies: LimitRow[]; label: (symbol: string) => string; set: boolean }) {
  if (!set) return <p className="text-muted">Type the share you want a holding to be, and the most you want in a sector or currency. Leave a box empty for none.</p>;
  const off = holdings.filter(({ mark }) => mark).map(({ symbol, mark }) => `${label(symbol)} (${mark})`);
  const over = [...sectors, ...currencies].filter((each) => each.over !== undefined).map(({ name }) => name);
  if (off.length + over.length === 0) return <p role="status">Everything is within your targets and limits.</p>;
  return (
    <div role="status" className="flex flex-col gap-0.5 text-warn">
      {off.length > 0 && <p>Off target: {off.join(", ")}.</p>}
      {over.length > 0 && <p>Over your limit: {over.join(", ")}.</p>}
    </div>
  );
}

function Limits({ title, rows, base, boxes, onType }: { title: string; rows: LimitRow[]; base: string; boxes: Record<string, string>; onType: (boxes: Record<string, string>) => void }) {
  return (
    <Table
      label={`Limits by ${title.toLowerCase()}`}
      rows={rows}
      id={({ name }) => name}
      columns={[
        { id: "name", title, left: true, className: `${NAME} truncate`, value: ({ name }) => name, cell: ({ name }) => <span title={name}>{name}</span> },
        { id: "now", title: "Now", value: ({ weight }) => weight, cell: ({ weight }) => formatFraction(weight) },
        { id: "limit", title: "Limit %", value: ({ limit }) => limit, cell: ({ name }) => <Percent name={`Limit for ${name}`} value={boxes[name] ?? ""} onChange={(text) => onType({ ...boxes, [name]: text })} /> },
        { id: "over", title: "Over by", value: ({ over }) => over, cell: ({ over }) => (over === undefined ? NONE : points(over)) },
        { id: "amount", title: `Over, ${base}`, show: "hidden @md:table-cell", value: ({ amount }) => amount, cell: ({ amount }) => (amount === undefined ? NONE : formatChange(Math.round(amount), 0)) },
        {
          id: "mark",
          title: "Mark",
          untitled: true,
          cell: ({ over, limit }) => <span className={over === undefined ? "text-muted" : "text-warn"}>{over !== undefined ? "Over" : limit === undefined ? "" : "Within"}</span>,
        },
      ]}
    />
  );
}

function Percent({ name, value, onChange }: { name: string; value: string; onChange: (text: string) => void }) {
  return <input aria-label={`${name}, percent`} value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" autoComplete="off" className={`${FIELD} w-12 text-right`} />;
}
