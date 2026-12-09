import { serveMcp } from "@/lib/mcp";
import { TOOLS } from "@/lib/mcpTools";

/**
 * POST /api/mcp: FinTerminal as an MCP server, for Claude. Add it to Claude Code with
 * `claude mcp add --transport http finterminal http://localhost:3000/api/mcp`.
 */
export async function POST(request: Request) {
  return serveMcp(request, TOOLS);
}

/** MCP's optional stream from the server: this one has nothing to send unasked. */
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
