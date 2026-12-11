// FinTerminal as an MCP server, so Claude can use its data as tools. This server makes no LLM calls: Claude calls in.
// MCP's Streamable HTTP transport, stateless, with JSON answers and tools only: https://modelcontextprotocol.io/specification
import { ApiError } from "./api";

/** A tool Claude can call. `run` answers with JSON, or throws: an ApiError's message reaches the model. */
export interface Tool {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

/** Protocol versions this server speaks, newest first. Tools work the same in each. */
export const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

type Id = string | number;

const result = (id: Id, value: unknown) => ({ jsonrpc: "2.0", id, result: value });
const failure = (id: Id | null, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The answer to one JSON-RPC message: a response for a request, nothing for a notification. */
export async function handle(message: unknown, tools: Tool[]): Promise<object | undefined> {
  if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    // A client's response to a request of ours: this server makes none, so there's nothing to answer.
    if (isObject(message) && ("result" in message || "error" in message)) return undefined;
    return failure(null, -32600, "Invalid request");
  }
  const { id, method } = message;
  const params = isObject(message.params) ? message.params : {};
  if (typeof id !== "string" && typeof id !== "number") return undefined;

  switch (method) {
    case "initialize": {
      const asked = params.protocolVersion;
      return result(id, {
        protocolVersion: typeof asked === "string" && VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "finterminal", version: "0.1.0" },
        instructions:
          "Market data from FinTerminal, running on this PC. Prices come from Yahoo Finance and may be delayed. Every answer says when its data is from.",
      });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = tools.find(({ name }) => name === params.name);
      if (!tool) return failure(id, -32602, `Unknown tool: ${String(params.name)}`);
      return result(id, await call(tool, isObject(params.arguments) ? params.arguments : {}));
    }
    default:
      return failure(id, -32601, `Method not found: ${method}`);
  }
}

/**
 * Runs a tool for a model: its answer as JSON text, or a failure's message, so the model can say what went wrong.
 */
export async function runTool(tool: Tool, args: Record<string, unknown>): Promise<{ output: unknown; text: string; isError: boolean }> {
  try {
    const output = await tool.run(args);
    return { output, text: JSON.stringify(output), isError: false };
  } catch (error) {
    if (!(error instanceof ApiError)) console.error(error);
    const text = error instanceof ApiError ? error.message : "The data source failed. Try again shortly.";
    return { output: text, text, isError: true };
  }
}

/** A tool's answer as MCP content. A failure goes to the model as an error result. */
async function call(tool: Tool, args: Record<string, unknown>) {
  const { text, isError } = await runTool(tool, args);
  return isError ? { content: [{ type: "text", text }], isError } : { content: [{ type: "text", text }] };
}

const LOCAL_NAMES = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Whether a request may come in from `origin` to `host`, its Host header. This turns away web pages, including one
 * that points its own name at this machine (DNS rebinding), as MCP asks of local servers, and one on another port of
 * this machine, like another dev server. Claude Code sends no origin, and nor does a browser on a GET to its own
 * site, so then the Host header must name this machine: a rebound page's still names the page's site.
 */
export function isLocalOrigin(origin: string | null, host: string | null): boolean {
  if (origin === null) return host !== null && LOCAL_NAMES.some((name) => host === name || host.startsWith(`${name}:`));
  try {
    const url = new URL(origin);
    return LOCAL_NAMES.includes(url.hostname) && url.host === host;
  } catch {
    return false;
  }
}

/** Answers one POST to the MCP endpoint. */
export async function serveMcp(request: Request, tools: Tool[]): Promise<Response> {
  if (!isLocalOrigin(request.headers.get("origin"), request.headers.get("host"))) return Response.json(failure(null, -32600, "Only local clients may call this server"), { status: 403 });
  let message: unknown;
  try {
    message = await request.json();
  } catch {
    return Response.json(failure(null, -32700, "Parse error"), { status: 400 });
  }
  const answer = await handle(message, tools);
  return answer ? Response.json(answer) : new Response(null, { status: 202 });
}
