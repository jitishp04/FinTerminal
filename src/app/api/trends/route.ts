import type { NextRequest } from "next/server";
import { readSymbols, respond } from "@/lib/api";
import { loadTrendChanges } from "@/lib/load";

/** GET /api/trends?symbols=KO,SPY → TrendChanges: whose trend, or side of the 40-week line, changed in a week. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async () => loadTrendChanges(readSymbols(params, "symbols")));
}
