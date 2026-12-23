import { useQuery } from "@tanstack/react-query";
import { fetchApi } from "@/lib/fetchApi";
import { formatPercent } from "@/lib/format";
import { sparkPoints } from "@/lib/macro";
import { toneOf } from "./Move";
import type { Column } from "./Table";

const [WIDTH, HEIGHT] = [40, 20];

/** Six months of each symbol's closes, one a week. */
export function useLines(symbols: string[]): Record<string, number[]> {
  const { data } = useQuery({
    queryKey: ["lines", symbols],
    queryFn: async () => (await fetchApi<{ lines: Record<string, number[]> }>(`/api/lines?symbols=${symbols.map(encodeURIComponent).join(",")}`)).lines,
    enabled: symbols.length > 0,
    staleTime: 60 * 60_000,
  });
  return data ?? {};
}

/** One of those as a line. Empty, it keeps its room. */
export const SmallLine = ({ closes = [] }: { closes?: number[] }) => (
  <svg aria-hidden width={WIDTH} height={HEIGHT} className="shrink-0 overflow-visible text-muted">
    {closes.length > 1 && <polyline points={sparkPoints(closes, WIDTH, HEIGHT)} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />}
  </svg>
);

/** A column with each symbol's line over six months, and how far its price is from where that starts. */
export function halfYearColumn<Row extends { symbol: string }>(lines: Record<string, number[]>, priceOf: (row: Row) => number | undefined, show: string): Column<Row> {
  const move = (row: Row) => {
    const [first, ...since] = lines[row.symbol] ?? [];
    const price = priceOf(row);
    // Yahoo has only the latest price of some, which is no six months.
    return since.length > 0 && price !== undefined ? 100 * (price / first - 1) : undefined;
  };
  return {
    id: "half-year",
    title: "6 months",
    show,
    value: move,
    cell: (row) => {
      const moved = move(row);
      return (
        <span className="flex items-center justify-end gap-2">
          <SmallLine closes={lines[row.symbol]} />
          <span className={`min-w-16 ${toneOf(moved ?? 0)}`}>{moved === undefined ? "—" : formatPercent(moved)}</span>
        </span>
      );
    },
  };
}
