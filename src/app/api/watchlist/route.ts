import { after } from "next/server";
import { sendBriefList } from "@/lib/briefList";
import { serveWatchlist } from "@/lib/watchlistFile";

/** GET /api/watchlist → { symbols, saved }: the watchlist the server keeps, or the default before one is saved. */
export async function GET(request: Request) {
  after(sendBriefList);
  return serveWatchlist(request);
}

/** PUT /api/watchlist `{ symbols }` → { symbols, saved }: saves the whole list. From this PC only. */
export async function PUT(request: Request) {
  after(sendBriefList);
  return serveWatchlist(request);
}
