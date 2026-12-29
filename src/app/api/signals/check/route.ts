import { loadSignals } from "@/lib/load";
import { serveLocal } from "@/lib/portfolioFile";
import { checkSignalList, checkTrades } from "@/lib/signalList";

/** POST /api/signals/check `{ symbols, rule, cost, trades }` → Signals: where the rule is on each stock after its last close, and on those you've logged. Saves nothing. */
export async function POST(request: Request) {
  return serveLocal(request, async (body) => loadSignals(checkSignalList(body), checkTrades((body as { trades?: unknown }).trades ?? [])), "your signals");
}
