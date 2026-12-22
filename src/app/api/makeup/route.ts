import type { NextRequest } from "next/server";
import { readSymbols, respond } from "@/lib/api";
import { loadMakeups } from "@/lib/load";

/** GET /api/makeup?symbols=KO,SPY → { makeups, failed }: each one's sectors and country, and the symbols Yahoo didn't answer for. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async () => loadMakeups(readSymbols(params, "symbols")));
}
