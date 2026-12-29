import { loadIndexCloses } from "@/lib/load";
import { serveLocal } from "@/lib/portfolioFile";
import { readTrades } from "@/lib/signalList";

/** GET /api/signals/index → `{ "2026-12-04": 6800.1 }`: the S&P 500 on the days you bought and sold the trades you've finished. */
export async function GET(request: Request) {
  return serveLocal(request, async () => loadIndexCloses(await readTrades()), "your trades");
}
