import { ApiError } from "@/lib/api";
import { loadFinds } from "@/lib/load";
import { serveLocal } from "@/lib/portfolioFile";
import { MARKETS } from "@/lib/signalFinder";
import { checkSignalList } from "@/lib/signalList";

/** POST /api/signals/find `{ market, symbols, rule, cost, swedishCost }` → Finds: a market's stocks that make money and fit the rule. Saves nothing. */
export async function POST(request: Request) {
  return serveLocal(
    request,
    async (body) => {
      const market = MARKETS.find(({ id }) => id === (body as { market?: unknown } | null)?.market);
      if (!market) throw new ApiError(400, `Send the market to look in: ${MARKETS.map(({ id }) => id).join(", ")}.`);
      return loadFinds(checkSignalList(body), market.id);
    },
    "your signals",
  );
}
