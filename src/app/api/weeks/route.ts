import type { NextRequest } from "next/server";
import { ApiError, readSymbols, respond } from "@/lib/api";
import { loadPriceWeeks } from "@/lib/load";
import { isCurrency } from "@/lib/portfolio";

/** GET /api/weeks?symbols=KO,VOLV-B.ST&base=SEK → PriceWeeks: five years of weekly prices in one currency, for a portfolio's risk. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async () => {
    const base = params.get("base") ?? "";
    if (!isCurrency(base)) throw new ApiError(400, "Missing ?base=, a currency's three letters, e.g. ?base=SEK");
    return loadPriceWeeks(readSymbols(params, "symbols"), base);
  });
}
