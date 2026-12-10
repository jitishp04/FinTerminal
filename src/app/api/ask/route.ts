import { serveAsk } from "@/lib/agent";

/** POST /api/ask `{ question }`: ASK's answer from the local model, with the tools it called. From this PC only. */
export async function POST(request: Request) {
  return serveAsk(request);
}
