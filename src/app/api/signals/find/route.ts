import { loadFinds } from "@/lib/load";
import { serveLocal } from "@/lib/portfolioFile";
import { checkSignalList } from "@/lib/signalList";

/** POST /api/signals/find `{ symbols, rule, cost }` → Finds: the S&P 500's stocks that make money and fit the rule, the nearest to a buy first. Saves nothing. */
export async function POST(request: Request) {
  return serveLocal(request, async (body) => loadFinds(checkSignalList(body)), "your signals");
}
