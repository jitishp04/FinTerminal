import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchApi } from "@/lib/fetchApi";
import { type Portfolio, rateSymbols, valuePortfolio } from "@/lib/portfolio";
import { useQuotes } from "./quotes";

const PORTFOLIO = ["portfolio"];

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
