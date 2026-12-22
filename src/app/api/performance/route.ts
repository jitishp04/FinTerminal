import { loadPerformance } from "@/lib/load";
import { readSavedDays, serveLocal } from "@/lib/portfolioFile";

/** GET /api/performance → Performance, or null before anything is saved: your portfolio's return since the first saved day, beside the markets. Percentages only. */
export async function GET(request: Request) {
  return serveLocal(request, async () => (await loadPerformance(await readSavedDays())) ?? null);
}
