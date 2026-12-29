import { serveLocal } from "@/lib/portfolioFile";
import { checkTrades, readTrades, writeTrades } from "@/lib/signalList";

const WHAT = "your trades";

/** GET /api/signals/trades → LoggedTrade[]: the trades you've logged, oldest first. */
export async function GET(request: Request) {
  return serveLocal(request, readTrades, WHAT);
}

/** PUT /api/signals/trades `LoggedTrade[]` → LoggedTrade[]: saves them whole. From this PC only. */
export async function PUT(request: Request) {
  return serveLocal(request, async (body) => writeTrades(checkTrades(body)), WHAT);
}
