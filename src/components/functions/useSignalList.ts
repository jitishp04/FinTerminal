import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import type { SignalList, Signals } from "@/lib/ruleSignals";
import { type Finds, type MarketId, MARKETS } from "@/lib/signalFinder";
import { isOpen, type LoggedTrade } from "@/lib/signalTrades";

const LIST = ["signals"];
const TRADES = ["signal trades"];
const SAVE = ["save signals"];
const MINUTE = 60_000;

const send = (method: string, body: object): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** The list and the rule the server keeps. A change shows at once, and is saved behind it: one after the other, as a slider makes many. If saving fails, they go back. */
export function useSignalList() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: LIST, queryFn: () => fetchApi<SignalList>("/api/signals") });
  const [changed, setChanged] = useState<SignalList>();
  const save = useMutation({
    mutationKey: SAVE,
    scope: { id: SAVE[0] },
    mutationFn: (list: SignalList) => fetchApi<SignalList>("/api/signals", send("PUT", list)),
    onSettled: async (_saved, _error, list) => {
      // More are on their way: the last one asks what was saved.
      if (queryClient.isMutating({ mutationKey: SAVE }) > 1) return;
      await queryClient.invalidateQueries({ queryKey: LIST });
      setChanged((latest) => (latest === list ? undefined : latest));
    },
  });
  return {
    list: changed ?? data,
    error,
    change: (list: SignalList) => {
      setChanged(list);
      save.mutate(list);
    },
    saveError: save.error,
  };
}

/** The trades you've logged. One counts once the server has it, so a form stays until then. */
export function useSignalTrades() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: TRADES, queryFn: () => fetchApi<LoggedTrade[]>("/api/signals/trades") });
  const save = useMutation({
    mutationFn: (trades: LoggedTrade[]) => fetchApi<LoggedTrade[]>("/api/signals/trades", send("PUT", trades)),
    onSuccess: (saved) => queryClient.setQueryData(TRADES, saved),
  });
  return { trades: data, error, save };
}

/** The S&P 500 on the days of the trades you've finished, which the server knows from its own copy. */
export function useIndexCloses(trades: LoggedTrade[] | undefined) {
  const finished = trades?.filter((trade) => !isOpen(trade)) ?? [];
  return useQuery({
    queryKey: ["signal index", finished],
    queryFn: () => fetchApi<Record<string, number>>("/api/signals/index"),
    enabled: finished.length > 0,
    placeholderData: keepPreviousData,
    // The close of a day you've just sold on comes in overnight.
    refetchInterval: pollEvery(30 * MINUTE),
    staleTime: 10 * MINUTE,
  });
}

/** The time, by the minute: once a close has passed, a buy for it has too. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), MINUTE);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Whether there's anything of yours to check: a stock you follow, or one you've logged and still own. */
export const hasStocks = (list: SignalList, trades: LoggedTrade[]) => list.symbols.length > 0 || trades.some(isOpen);

/** Where a list's rule is on each stock you follow, and on those you've logged. Closes come once a day, so it doesn't ask often. */
export function useSignalCheck(list: SignalList | undefined, trades: LoggedTrade[] | undefined) {
  return useQuery({
    queryKey: ["signal check", list?.symbols, list?.rule, list?.cost, list?.swedishCost, trades],
    queryFn: () => fetchApi<Signals>("/api/signals/check", send("POST", { ...list!, trades })),
    enabled: list !== undefined && trades !== undefined && hasStocks(list, trades),
    placeholderData: keepPreviousData,
    refetchInterval: pollEvery(30 * MINUTE),
    staleTime: 10 * MINUTE,
  });
}

/** A market's stocks that fit a list's rule. The first look at a rule asks for many prices, and the server keeps them. */
function useFinds(list: SignalList | undefined, market: MarketId) {
  return useQuery({
    queryKey: ["signal finds", market, list?.rule, market === "stockholm" ? list?.swedishCost : list?.cost],
    queryFn: () => fetchApi<Finds>("/api/signals/find", send("POST", { ...list!, symbols: [], market })),
    enabled: list?.markets.includes(market) ?? false,
    placeholderData: keepPreviousData,
    refetchInterval: pollEvery(30 * MINUTE),
    staleTime: 10 * MINUTE,
  });
}

/** Each market a list looks through, with what was found there. One that fails leaves the others. */
export function useMarkets(list: SignalList | undefined) {
  const looks = { sp500: useFinds(list, "sp500"), stockholm: useFinds(list, "stockholm"), us: useFinds(list, "us") };
  return MARKETS.filter(({ id }) => list?.markets.includes(id)).map(({ id, name }) => {
    const { data, error, isPending, isPlaceholderData } = looks[id];
    return { id, name, finds: data, error, isPending, isPlaceholderData };
  });
}
export type MarketLook = ReturnType<typeof useMarkets>[number];
