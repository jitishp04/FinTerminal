import type { NextRequest } from "next/server";
import { readSymbols, respond } from "@/lib/api";
import { upcomingEarnings } from "@/lib/providers/yahoo";

/** GET /api/reports?symbols=KO,MCD → { reports: NextReport[] }, for those Yahoo has a date for. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async () => ({ reports: await upcomingEarnings(readSymbols(params, "symbols")) }));
}
