import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { handle, isLocalOrigin, serveMcp, type Tool, VERSIONS } from "./mcp";

const echo: Tool = {
  name: "echo",
  description: "Answers with its arguments.",
  inputSchema: { type: "object", properties: { word: { type: "string" } } },
  run: async (args) => ({ said: args.word }),
};
const broken = (error: Error): Tool => ({ ...echo, name: "broken", run: async () => Promise.reject(error) });

const request = (method: string, params?: object, id: number | string = 1) => ({ jsonrpc: "2.0", id, method, ...(params && { params }) });

describe("handle", () => {
  it("agrees to the client's protocol version when it speaks it, and offers its newest otherwise", async () => {
    for (const asked of VERSIONS) {
      expect(await handle(request("initialize", { protocolVersion: asked }), [])).toMatchObject({ id: 1, result: { protocolVersion: asked } });
    }
    expect(await handle(request("initialize", { protocolVersion: "2099-01-01" }), [])).toMatchObject({ result: { protocolVersion: VERSIONS[0] } });
  });

  it("says it has tools, and who it is", async () => {
    expect(await handle(request("initialize", { protocolVersion: VERSIONS[0] }), [])).toMatchObject({
      jsonrpc: "2.0",
      result: { capabilities: { tools: {} }, serverInfo: { name: "finterminal" } },
    });
  });

  it("lists each tool's name, description and input schema, and not its code", async () => {
    expect(await handle(request("tools/list"), [echo])).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { tools: [{ name: "echo", description: echo.description, inputSchema: echo.inputSchema }] },
    });
  });

  it("calls a tool and answers with its JSON as text", async () => {
    expect(await handle(request("tools/call", { name: "echo", arguments: { word: "hi" } }, "a"), [echo])).toEqual({
      jsonrpc: "2.0",
      id: "a",
      result: { content: [{ type: "text", text: '{"said":"hi"}' }] },
    });
  });

  it("gives a tool's own error to the model as an error result", async () => {
    const answer = await handle(request("tools/call", { name: "broken" }), [broken(new ApiError(404, "No data for ZZZZ"))]);
    expect(answer).toMatchObject({ result: { content: [{ type: "text", text: "No data for ZZZZ" }], isError: true } });
  });

  it("hides an unexpected error's details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const answer = await handle(request("tools/call", { name: "broken" }), [broken(new Error("socket hang up"))]);
    expect(answer).toMatchObject({ result: { content: [{ text: "The data source failed. Try again shortly." }], isError: true } });
  });

  it("answers an unknown tool or method with a JSON-RPC error", async () => {
    expect(await handle(request("tools/call", { name: "nope" }), [echo])).toMatchObject({ error: { code: -32602 } });
    expect(await handle(request("resources/list"), [echo])).toMatchObject({ id: 1, error: { code: -32601 } });
  });

  it("answers pings", async () => {
    expect(await handle(request("ping"), [])).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });

  it("answers nothing to a notification or a client's response", async () => {
    expect(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }, [])).toBeUndefined();
    expect(await handle({ jsonrpc: "2.0", id: 1, result: {} }, [])).toBeUndefined();
  });

  it("turns away what isn't JSON-RPC 2.0", async () => {
    expect(await handle({ id: 1, method: "ping" }, [])).toMatchObject({ id: null, error: { code: -32600 } });
    expect(await handle([request("ping")], [])).toMatchObject({ error: { code: -32600 } });
  });
});

describe("isLocalOrigin", () => {
  it("lets in clients with no origin, like Claude Code, and FinTerminal's own pages", () => {
    expect(isLocalOrigin(null, "localhost:3000")).toBe(true);
    expect(isLocalOrigin(null, "127.0.0.1:3001")).toBe(true);
    expect(isLocalOrigin("http://localhost:3000", "localhost:3000")).toBe(true);
    expect(isLocalOrigin("http://127.0.0.1:3001", "127.0.0.1:3001")).toBe(true);
    expect(isLocalOrigin("http://[::1]:3000", "[::1]:3000")).toBe(true);
  });

  it("turns away other sites, including one named to look local or pointed at this machine", () => {
    expect(isLocalOrigin("https://example.com", "localhost:3000")).toBe(false);
    expect(isLocalOrigin("http://localhost.example.com", "localhost:3000")).toBe(false);
    expect(isLocalOrigin("http://rebound.example:3000", "rebound.example:3000")).toBe(false);
    expect(isLocalOrigin("null", "localhost:3000")).toBe(false);
  });

  it("turns away a request with no origin unless its Host names this machine, as a rebound page's GET doesn't", () => {
    expect(isLocalOrigin(null, "rebound.example:3000")).toBe(false);
    expect(isLocalOrigin(null, "localhost.example.com:3000")).toBe(false);
    expect(isLocalOrigin(null, null)).toBe(false);
  });

  it("turns away a page on another port of this machine", () => {
    expect(isLocalOrigin("http://localhost:3100", "localhost:3000")).toBe(false);
    expect(isLocalOrigin("http://localhost:3000", null)).toBe(false);
  });
});

describe("serveMcp", () => {
  const post = (body: string, headers: Record<string, string> = {}) =>
    serveMcp(new Request("http://localhost:3000/api/mcp", { method: "POST", body, headers: { "content-type": "application/json", host: "localhost:3000", ...headers } }), [echo]);

  it("answers a request with JSON", async () => {
    const response = await post(JSON.stringify(request("tools/list")));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ result: { tools: [{ name: "echo" }] } });
  });

  it("accepts a notification with 202 and no body", async () => {
    const response = await post(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
  });

  it("refuses a web page from another site, and lets in FinTerminal's own", async () => {
    expect((await post(JSON.stringify(request("ping")), { origin: "https://example.com" })).status).toBe(403);
    expect((await post(JSON.stringify(request("ping")), { origin: "http://localhost:3000" })).status).toBe(200);
  });

  it("says so when the body isn't JSON", async () => {
    const response = await post("{");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: -32700 } });
  });
});
