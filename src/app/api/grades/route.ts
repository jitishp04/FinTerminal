import type { NextRequest } from "next/server";
import { readSymbols, respond } from "@/lib/api";
import { loadGrades } from "@/lib/load";

/** GET /api/grades?symbols=KO,SPY → { grades, failed }: each one's DCA zone this month. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async () => loadGrades(readSymbols(params, "symbols")));
}
