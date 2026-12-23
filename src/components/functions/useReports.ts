import { useQuery } from "@tanstack/react-query";
import { fetchApi } from "@/lib/fetchApi";
import type { NextReport } from "@/lib/types";

/** When each of these companies reports next, for those Yahoo has a date for. */
export function useReports(symbols: string[]) {
  return useQuery({
    queryKey: ["reports", symbols],
    queryFn: async () => (await fetchApi<{ reports: NextReport[] }>(`/api/reports?symbols=${symbols.map(encodeURIComponent).join(",")}`)).reports,
    enabled: symbols.length > 0,
    staleTime: 60 * 60_000,
  });
}
