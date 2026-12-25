import { after } from "next/server";
import { sendBriefList } from "@/lib/briefList";
import { servePortfolio } from "@/lib/portfolioFile";

/** GET /api/portfolio → { base, holdings, cash }: your positions, or an empty portfolio before any are saved. */
export async function GET(request: Request) {
  after(sendBriefList);
  return servePortfolio(request);
}

/** PUT /api/portfolio `{ base, holdings, cash }` → the same, saved whole. From this PC only. */
export async function PUT(request: Request) {
  after(sendBriefList);
  return servePortfolio(request);
}
