import { serveBrief } from "@/lib/briefStore";

/** GET /api/brief[?date=YYYY-MM-DD] → { dates, date, text, symbols }: the latest brief, or that day's. From this PC only. */
export async function GET(request: Request) {
  return serveBrief(request);
}
