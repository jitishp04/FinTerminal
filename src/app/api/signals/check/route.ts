import { loadSignals } from "@/lib/load";
import { serveLocal } from "@/lib/portfolioFile";
import { checkSignalList } from "@/lib/signalList";

/** POST /api/signals/check `{ symbols, rule, cost }` → Signals: where the rule is on each stock after its last close. Saves nothing. */
export async function POST(request: Request) {
  return serveLocal(request, async (body) => loadSignals(checkSignalList(body)), "your signals");
}
