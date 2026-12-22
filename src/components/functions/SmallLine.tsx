import { useQuery } from "@tanstack/react-query";
import { fetchApi } from "@/lib/fetchApi";
import { sparkPoints } from "@/lib/macro";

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
