import { connection } from "next/server";
import { respond } from "@/lib/api";
import { loadValuation } from "@/lib/load";

/**
 * GET /api/valuation → Valuation: each index's P/E and EPS on trailing earnings and on this and next fiscal
 * year's estimates, and the 10-year Treasury yield. An index that can't be worked out comes with its error,
 * and the other still shows.
 */
export async function GET() {
  // It reads nothing from the request, so without this the build would freeze the answer.
  await connection();
  return respond(loadValuation);
}
