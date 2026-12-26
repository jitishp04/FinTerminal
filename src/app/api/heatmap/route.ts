import { connection } from "next/server";
import { respond } from "@/lib/api";
import { loadIndexMap } from "@/lib/load";

/** GET /api/heatmap → IndexMap: every S&P 500 stock with its sector, its size and the day's move. */
export async function GET() {
  // It reads nothing from the request, so without this the build would freeze the answer.
  await connection();
  return respond(loadIndexMap);
}
