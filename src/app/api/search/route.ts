import { ApiError } from "@/lib/api";
import { myCompanies } from "@/lib/myCompanies";
import { serveLocal } from "@/lib/portfolioFile";
import { companies } from "@/lib/providers/yahoo";

const LONGEST = 80;

/**
 * GET /api/search?q=coca-cola → { companies }: what Yahoo finds by that name.
 * GET /api/search → { companies }: what you own and what you watch. From this PC only.
 */
export async function GET(request: Request) {
  return serveLocal(request, async () => {
    const name = new URL(request.url).searchParams.get("q")?.trim();
    if (name === undefined) return { companies: await myCompanies() };
    if (!name || name.length > LONGEST) throw new ApiError(400, `Give a name of 1 to ${LONGEST} characters, e.g. ?q=coca-cola`);
    return { companies: await companies(name) };
  });
}
