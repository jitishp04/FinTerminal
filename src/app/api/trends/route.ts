import type { NextRequest } from "next/server";
import { readSymbols, respond } from "@/lib/api";
import { loadTrends } from "@/lib/load";

/** GET /api/trends?symbols=KO,SPY → Trends: each one's trend, and whose trend, or side of the 40-week line, changed in a week. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async () => loadTrends(readSymbols(params, "symbols")));
}
