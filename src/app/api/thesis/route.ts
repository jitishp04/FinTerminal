import type { NextRequest } from "next/server";
import { readSymbol, respond } from "@/lib/api";
import { loadThesis } from "@/lib/load";
import type { Thesis } from "@/lib/types";

/** GET /api/thesis?symbol=AAPL → Thesis: the symbol's weeks, its market's over the same years, and its report dates. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async (): Promise<Thesis> => loadThesis(readSymbol(params, "symbol")));
}
