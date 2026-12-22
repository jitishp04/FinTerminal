import { serveLocal } from "@/lib/portfolioFile";
import { checkMatch, matchRows } from "@/lib/portfolioMatch";

/** POST /api/portfolio/match `{ currency, rows }` → { matches }: the Yahoo listing for each position in a broker's file. Saves nothing. */
export async function POST(request: Request) {
  return serveLocal(request, async (body) => {
    const { currency, rows } = checkMatch(body);
    return { matches: await matchRows(rows, currency) };
  });
}
