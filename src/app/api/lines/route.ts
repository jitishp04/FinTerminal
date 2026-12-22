import type { NextRequest } from "next/server";
import { readSymbols, respond } from "@/lib/api";
import { loadLines } from "@/lib/load";

/** GET /api/lines?symbols=KO,VOLV-B.ST → { lines: Record<string, number[]> }: a close a week over six months, for the small charts in a list. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return respond(async () => ({ lines: await loadLines(readSymbols(params, "symbols")) }));
}
