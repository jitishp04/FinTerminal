import type { Command } from "@/lib/commands";
import { formatFraction, formatInteger, formatPercent } from "@/lib/format";
import type { Cash, Portfolio, ValuedPortfolio, Worth } from "@/lib/portfolio";
import { shortName } from "@/lib/shortName";
import { driftOf, percentText, type TargetRow } from "@/lib/targets";
import { toneOf } from "./Move";
import { StockName } from "./StockName";
import type { Column } from "./Table";

export type Holding = ValuedPortfolio["holdings"][number];

/** A holding, or some cash. */
export interface Row {
  name: string;
  worth: Worth;
  symbol?: string;
  holding?: Holding;
  cash?: Cash;
  target?: TargetRow;
}

/** The holdings and the cash, as rows for a table. */
export function rowsOf(valued: ValuedPortfolio, rules: Portfolio["rules"]): { rows: Row[]; cash: Row[] } {
  const targets = new Map(driftOf(valued, { sectors: [], currencies: [] }, rules).holdings.map((each) => [each.symbol, each]));
  return {
    rows: valued.holdings.map((holding) => ({ name: holding.quote?.name ?? holding.own?.name ?? holding.symbol, worth: holding, symbol: holding.symbol, holding, target: targets.get(holding.symbol) })),
    cash: valued.cash.map((each) => ({ name: `${each.currency} cash`, worth: each, cash: each })),
  };
}

export const NONE = <span className="text-muted">—</span>;

/** What it moved today, in percent of what it was worth before. */
const todayPercent = ({ value, today }: Worth) => (value === undefined || today === undefined || value === today ? undefined : (100 * today) / (value - today));

/** The columns of Home's table and Portfolio's: the name, what it's worth, its share beside its target, and how it's doing. */
export function holdingColumns(all: Row[], loading: boolean, onOpen: (command: Command) => void) {
  const longest = Math.max(...all.flatMap(({ worth, target }) => [worth.weight ?? 0, target?.target ?? 0]));
  return {
    name: {
      id: "name",
      title: "Holding",
      left: true,
      // All the width that's left, and not a share of it: the bars beside it widen by themselves.
      className: "w-full max-w-0",
      value: (row) => shortName(row.name),
      cell: (row) => (row.symbol ? <StockName symbol={row.symbol} name={row.name} onOpen={onOpen} /> : row.name),
    },
    value: {
      id: "value",
      title: "Value",
      value: ({ worth }) => worth.value,
      cell: ({ worth }) => (worth.value === undefined ? <span className="text-muted">{loading ? "…" : worth.missing}</span> : formatInteger(worth.value)),
    },
    share: {
      id: "share",
      title: "Share",
      about: "Its share of the whole portfolio, cash included. The line on a bar is your target.",
      value: ({ worth }) => worth.weight,
      cell: (row) => <Share {...row} longest={longest} />,
    },
    todayPercent: {
      id: "today-percent",
      title: "Today",
      about: "What it moved today in percent, exchange rates included",
      value: ({ worth }) => todayPercent(worth),
      cell: ({ worth }) => (todayPercent(worth) === undefined ? NONE : <span className={toneOf(Math.round(worth.today!))}>{formatPercent(todayPercent(worth)!)}</span>),
    },
    gainPercent: {
      id: "gain-percent",
      title: "Gain",
      about: "What it has gained since you bought it, in percent",
      value: ({ holding }) => holding?.gain?.percent,
      cell: ({ holding }) => (holding?.gain ? <span className={toneOf(holding.gain.total)}>{formatPercent(holding.gain.percent)}</span> : NONE),
    },
  } satisfies Record<string, Column<Row>>;
}

/** A row's share of the portfolio, as a bar with a line at its target. */
function Share({ worth: { weight }, target, longest }: Row & { longest: number }) {
  if (weight === undefined) return NONE;
  const width = (part: number) => `${(100 * part) / longest}%`;
  return (
    <span title={target?.target === undefined ? undefined : `${percentText(target.target)}% is your target`} className="flex items-center justify-end gap-2.5">
      <span className={target?.mark ? "text-warn" : ""}>{formatFraction(weight)}</span>
      {target?.mark && <span className="sr-only">, {target.mark} your target</span>}
      <span aria-hidden className="relative hidden h-1.5 w-20 rounded-[1px] bg-foreground/12 @3xl:block @5xl:w-28 @7xl:w-64">
        <span className="absolute inset-y-0 left-0 rounded-[1px] bg-foreground/70" style={{ width: width(weight) }} />
        {target?.target !== undefined && <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground ring-1 ring-background" style={{ left: width(target.target) }} />}
      </span>
    </span>
  );
}
