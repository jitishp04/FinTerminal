import { connection } from "next/server";
import { ApiError, respond } from "@/lib/api";
import * as fred from "@/lib/providers/fred";
import { nasdaq100Members, sp500Members } from "@/lib/providers/indexMembers";
import * as yahoo from "@/lib/providers/yahoo";
import type { IndexFailure, IndexValuation, Valuation } from "@/lib/types";
import { valueIndex } from "@/lib/valuation";

const INDICES = [
  { name: "S&P 500", symbol: "^GSPC", members: sp500Members },
  { name: "Nasdaq-100", symbol: "^NDX", members: nasdaq100Members },
];

/**
 * GET /api/valuation → Valuation: each index's P/E and EPS on trailing earnings and on this and next fiscal
 * year's estimates, and the 10-year Treasury yield. An index that can't be worked out comes with its error,
 * and the other still shows.
 */
export async function GET() {
  // It reads nothing from the request, so without this the build would freeze the answer.
  await connection();
  return respond(async (): Promise<Valuation> => {
    const [levels, treasury] = await Promise.all([
      yahoo.quote(INDICES.map(({ symbol }) => symbol)).catch(() => []),
      fred.latest("DGS10").catch(() => undefined),
    ]);
    const indices = await Promise.all(
      INDICES.map(async ({ name, symbol, members }): Promise<IndexValuation | IndexFailure> => {
        try {
          const list = await members();
          const level = levels.find((quote) => quote.symbol === symbol)?.price;
          return valueIndex({ name, symbol }, list, await yahoo.memberEarnings(list), level);
        } catch (error) {
          return { name, symbol, error: error instanceof ApiError ? error.message : "The data source failed. Try again shortly." };
        }
      }),
    );
    return { indices, ...(treasury && { treasury }) };
  });
}
