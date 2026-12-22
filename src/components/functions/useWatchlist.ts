import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { browserWatchlist, parseWatchlist } from "@/lib/watchlist";
import type { SavedWatchlist } from "@/lib/watchlistFile";

const WATCHLIST = ["watchlist"];

/**
 * The watchlist the server keeps, shared by everything that shows it. A change shows at once and is saved behind it; if saving
 * fails, the list goes back and says why. The first time the server has none, the list this browser kept moves over.
 */
export function useWatchlist() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: WATCHLIST, queryFn: () => fetchApi<SavedWatchlist>("/api/watchlist") });
  const save = useMutation({
    mutationFn: (symbols: string[]) =>
      fetchApi<SavedWatchlist>("/api/watchlist", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbols }) }),
    onMutate: async (symbols) => {
      await queryClient.cancelQueries({ queryKey: WATCHLIST });
      const previous = queryClient.getQueryData<SavedWatchlist>(WATCHLIST);
      queryClient.setQueryData<SavedWatchlist>(WATCHLIST, { symbols, saved: true });
      return { previous };
    },
    onError: (_error, _symbols, context) => queryClient.setQueryData(WATCHLIST, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: WATCHLIST }),
  });
  const moved = useRef(false);
  useEffect(() => {
    if (data?.saved !== false || moved.current) return;
    moved.current = true;
    const kept = browserWatchlist.read();
    if (kept !== null) save.mutate(parseWatchlist(kept), { onSuccess: () => browserWatchlist.forget() });
  }, [data, save]);
  return { symbols: data?.symbols, error, save: save.mutate, saveError: save.error };
}
