import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchApi } from "@/lib/fetchApi";
import type { Performance } from "@/lib/performance";
import { type Portfolio, rateSymbols, valuePortfolio } from "@/lib/portfolio";
import type { Held } from "@/lib/risk";
import type { PriceWeeks } from "@/lib/types";
import type { Grades, Trends } from "@/lib/worthALook";
import { useQuotes } from "./quotes";

const PORTFOLIO = ["portfolio"];
const HOUR = 60 * 60_000;

/** The portfolio the server keeps, shared by everything that shows it. A change shows once it's saved. */
export function usePortfolio() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: PORTFOLIO, queryFn: () => fetchApi<Portfolio>("/api/portfolio") });
  const save = useMutation({
    mutationFn: (portfolio: Portfolio) => fetchApi<Portfolio>("/api/portfolio", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(portfolio) }),
    onSuccess: (saved) => queryClient.setQueryData(PORTFOLIO, saved),
  });
  return { portfolio: data, error, save };
}

/** The portfolio's worth on live prices. While `loading`, what has no price yet isn't in the totals. */
export function useValued(portfolio: Portfolio) {
  const symbols = portfolio.holdings.map(({ symbol }) => symbol);
  const prices = useQuotes(symbols);
  const pairs = rateSymbols(portfolio, prices.quotes);
  const rates = useQuotes(pairs);
  return {
    valued: valuePortfolio(portfolio, prices.quotes, rates.quotes, new Date(Math.max(prices.updatedAt, rates.updatedAt))),
    // With nothing to ask for, there's nothing to wait for.
    loading: (symbols.length > 0 && prices.loading) || (pairs.length > 0 && rates.loading),
    error: prices.error ?? rates.error,
    hasData: prices.hasData,
  };
}

/** Its return since the first saved day, beside the markets. null before anything is saved. */
export function usePerformance(portfolio: Portfolio) {
  // Under the portfolio as saved, so an edit asks again.
  return useQuery({ queryKey: ["performance", portfolio], queryFn: () => fetchApi<Performance | null>("/api/performance"), staleTime: HOUR });
}

/** Each symbol's trend, and what changed in it in a week. */
export function useTrends(symbols: string[]) {
  const list = symbols.toSorted();
  return useQuery({
    queryKey: ["trends", list],
    queryFn: () => fetchApi<Trends>(`/api/trends?symbols=${list.map(encodeURIComponent).join(",")}`),
    enabled: list.length > 0,
    staleTime: 10 * 60_000,
  });
}

/** Each symbol's buy zone this month, and the month before's. */
export function useGrades(symbols: string[]) {
  const list = symbols.toSorted();
  return useQuery({
    queryKey: ["grades", list],
    queryFn: () => fetchApi<Grades>(`/api/grades?symbols=${list.map(encodeURIComponent).join(",")}`),
    enabled: list.length > 0,
    staleTime: HOUR,
  });
}

/** Five years of weekly prices for what's held, and the S&P 500's. */
export function usePriceWeeks(held: Held[], base: string) {
  const symbols = held.map(({ symbol }) => symbol).sort();
  return useQuery({
    queryKey: ["weeks", base, symbols],
    queryFn: () => fetchApi<PriceWeeks>(`/api/weeks?base=${base}&symbols=${symbols.map(encodeURIComponent).join(",")}`),
    enabled: symbols.length > 0,
    // Weekly prices, so a few hours old is as good as new.
    staleTime: 4 * HOUR,
  });
}
