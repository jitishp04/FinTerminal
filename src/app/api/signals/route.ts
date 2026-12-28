import { serveLocal } from "@/lib/portfolioFile";
import { checkSignalList, readSignalList, writeSignalList } from "@/lib/signalList";

const WHAT = "your signals";

/** GET /api/signals → SignalList: the stocks and the rule the server keeps, or an empty list with the rule at its start. */
export async function GET(request: Request) {
  return serveLocal(request, readSignalList, WHAT);
}

/** PUT /api/signals `{ symbols, rule, cost }` → SignalList: saves them whole. From this PC only. */
export async function PUT(request: Request) {
  return serveLocal(request, async (body) => writeSignalList(checkSignalList(body)), WHAT);
}
