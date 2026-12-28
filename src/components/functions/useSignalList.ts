import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { fetchApi, pollEvery } from "@/lib/fetchApi";
import type { SignalList, Signals } from "@/lib/ruleSignals";
import type { Finds } from "@/lib/signalFinder";

const LIST = ["signals"];
const SAVE = ["save signals"];
const MINUTE = 60_000;

const send = (method: string, list: SignalList): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(list) });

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

/** Where a list's rule is on each of its stocks. Closes come once a day, so it doesn't ask often. */
export function useSignalCheck(list: SignalList | undefined) {
  return useQuery({
    queryKey: ["signal check", list],
    queryFn: () => fetchApi<Signals>("/api/signals/check", send("POST", list!)),
    enabled: list !== undefined && list.symbols.length > 0,
    placeholderData: keepPreviousData,
    refetchInterval: pollEvery(30 * MINUTE),
    staleTime: 10 * MINUTE,
  });
}

/** The S&P 500's stocks that fit a rule. The first look at a rule asks for many prices, and the server keeps them. */
export function useFinds({ rule, cost }: SignalList) {
  return useQuery({
    queryKey: ["signal finds", rule, cost],
    queryFn: () => fetchApi<Finds>("/api/signals/find", send("POST", { symbols: [], rule, cost })),
    placeholderData: keepPreviousData,
    refetchInterval: pollEvery(30 * MINUTE),
    staleTime: 10 * MINUTE,
  });
}
