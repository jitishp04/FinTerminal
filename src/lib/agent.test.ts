import { AIMessage, FakeToolCallingModel } from "langchain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { ask, askGraph, ASK_TOOLS, plain, serveAsk, systemPrompt, warm } from "./agent";
import { health, resetHealth } from "./providers/health";
import { type AskAnswer, MAX_QUESTION } from "./types";

// Ollama's chat model, for the one test that lets ask build it. Every other test hands ask its model.
const { ChatOllama } = vi.hoisted(() => ({ ChatOllama: vi.fn() }));
vi.mock("@langchain/ollama", () => ({ ChatOllama }));

// Stand-ins for FinTerminal's tools, so no test reaches Yahoo.
vi.mock("./mcpTools", () => {
  const schema = { type: "object", properties: { symbol: { type: "string" } }, required: ["symbol"] };
  return {
    TOOLS: [
      { name: "quote", description: "Quotes", inputSchema: schema, run: async () => ({}) },
      { name: "thesis_check", description: "THS", inputSchema: schema, run: async ({ symbol }: { symbol: string }) => ({ symbol, trend: "Uptrend" }) },
      {
        name: "dca_optimizer",
        description: "DCA",
        inputSchema: schema,
        run: async ({ symbol }: { symbol: string }) => {
          if (symbol === "ZZQXW") throw new ApiError(404, "No data for ZZQXW");
          return { symbol, thisMonth: { zone: "2X Buy" } };
        },
      },
    ],
  };
});

const ollamaState = () => health().find(({ id }) => id === "ollama")?.state;

/** A chat model that gives `reply()` each turn, keeping itself when LangChain binds the tools. */
class ScriptedModel extends FakeToolCallingModel {
  constructor(private reply: () => AIMessage) {
    super({});
  }
  bindTools() {
    return this;
  }
  async _generate() {
    const message = this.reply();
    return { generations: [{ text: String(message.content), message }] };
  }
}

const failing = (failure: unknown) =>
  new ScriptedModel(() => {
    throw failure;
  });

/** A model that calls `calls` first, then answers. Its answer echoes what it read, tool results included. */
const callsThenAnswers = (...calls: { name: string; args: Record<string, unknown> }[]) =>
  new FakeToolCallingModel({ toolCalls: [calls.map((call, i) => ({ ...call, id: String(i) })), []] });

/** Stands in for Ollama's /api/chat, answering `reply` as it answers a request to load the model. */
const ollamaLoads = (reply: () => Promise<Response> = async () => Response.json({ done: true, done_reason: "load" })) => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => reply());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

/** The JSON body of the last request to `fetch`. */
const sentTo = (fetch: ReturnType<typeof ollamaLoads>) => JSON.parse(String(fetch.mock.lastCall?.[1].body));

beforeEach(() => {
  vi.stubEnv("FAIL_SOURCES", "");
  vi.stubEnv("OLLAMA_MODEL", "");
  vi.stubEnv("OLLAMA_URL", "");
  vi.stubEnv("OLLAMA_NUM_GPU", "");
  resetHealth();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the agent's setup", () => {
  it("offers only the thesis check and DCA", () => {
    expect(ASK_TOOLS.map(({ name }) => name)).toEqual(["thesis_check", "dca_optimizer"]);
  });

  it("dates its instructions", () => {
    // Noon here, so the date is the same in every time zone.
    const prompt = systemPrompt(new Date(2026, 11, 10, 12));
    expect(prompt).toContain("Today is 10 December 2026.");
    expect(prompt).not.toContain("{today}");
    expect(prompt).toContain("personal investment advice");
  });

  it("keeps every LangChain and LangSmith tracing switch off, so nothing leaves the PC", () => {
    for (const name of ["LANGSMITH_TRACING", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2"]) expect(process.env[name]).toBe("false");
  });
});

describe("askGraph", () => {
  it("runs the model, the tools it asks for, and the model again, until it answers", () => {
    const { nodes, edges } = askGraph(callsThenAnswers(), [], "Instructions").getGraph();
    expect(Object.keys(nodes).sort()).toEqual(["__end__", "__start__", "model", "tools"]);
    expect(edges.map(({ source, target, conditional }) => `${source} ${conditional ? "-?->" : "-->"} ${target}`).sort()).toEqual([
      "__start__ --> model",
      "model -?-> __end__",
      "model -?-> tools",
      "tools --> model",
    ]);
  });

  it("hands the model the question's signal, so cancelling it stops Ollama's answer too", async () => {
    const page = new AbortController();
    const seen: (boolean | undefined)[] = [];
    const chat = new ScriptedModel(() => new AIMessage("Hi"));
    // While the model answers, the page closes: the signal the model was given must abort with it.
    vi.spyOn(chat, "_generate").mockImplementation(async (...args: unknown[]) => {
      const { signal } = args[1] as { signal?: AbortSignal };
      seen.push(signal?.aborted);
      page.abort();
      seen.push(signal?.aborted);
      return { generations: [{ text: "Hi", message: new AIMessage("Hi") }] };
    });
    await expect(ask("Hi", { chat, signal: page.signal })).rejects.toMatchObject({ status: 499 });
    expect(seen).toEqual([false, true]);
  });
});

describe("ask", () => {
  it("answers with the tools it called, their results, the model and the time", async () => {
    const answer = await ask("What's NVDA's DCA zone?", { chat: callsThenAnswers({ name: "dca_optimizer", args: { symbol: "NVDA" } }) });
    expect(answer.calls).toEqual([{ name: "dca_optimizer", input: { symbol: "NVDA" }, output: { symbol: "NVDA", thisMonth: { zone: "2X Buy" } }, isError: false }]);
    // The fake model echoes what it read, so the tool's result reached it.
    expect(answer.answer).toContain("2X Buy");
    expect(answer).toMatchObject({ model: "qwen3.5:2b", ms: expect.any(Number) });
    expect(ollamaState()).toBe("ok");
  });

  it("gives the model its instructions", async () => {
    // The fake model echoes everything it read, its instructions included.
    expect((await ask("Hi", { chat: callsThenAnswers() })).answer).toContain("Today is");
  });

  it("builds Ollama's model with the model asked for and the settings", async () => {
    vi.stubEnv("OLLAMA_URL", "");
    vi.stubEnv("OLLAMA_NUM_GPU", "");
    ChatOllama.mockImplementation(function () {
      return callsThenAnswers();
    });
    await ask("Hi", { model: "granite4.2:3b" });
    expect(ChatOllama).toHaveBeenLastCalledWith({ model: "granite4.2:3b", baseUrl: "http://127.0.0.1:11434", temperature: 0, think: false, numCtx: 8192, numGpu: 999 });
    vi.stubEnv("OLLAMA_URL", "http://127.0.0.1:11500");
    vi.stubEnv("OLLAMA_NUM_GPU", "0");
    await ask("Hi");
    expect(ChatOllama).toHaveBeenLastCalledWith(expect.objectContaining({ model: "qwen3.5:2b", baseUrl: "http://127.0.0.1:11500", numGpu: 0 }));
  });

  it.each(["gpt-oss:120b-cloud", "glm-4.6:cloud"])("refuses %s, a cloud model that runs off this PC", async (model) => {
    await expect(ask("Hi", { chat: callsThenAnswers(), model })).rejects.toMatchObject({ status: 400, message: expect.stringContaining("ollama.com") });
    vi.stubEnv("OLLAMA_MODEL", model);
    await expect(ask("Hi", { chat: callsThenAnswers() })).rejects.toMatchObject({ status: 400 });
  });

  it("can call both tools for one question", async () => {
    const answer = await ask("TSLA's trend and zone?", {
      chat: callsThenAnswers({ name: "thesis_check", args: { symbol: "TSLA" } }, { name: "dca_optimizer", args: { symbol: "TSLA" } }),
    });
    expect(answer.calls.map(({ name }) => name).sort()).toEqual(["dca_optimizer", "thesis_check"]);
  });

  it("gives the model a tool's failure to explain, and records it", async () => {
    const answer = await ask("ZZQXW's zone?", { chat: callsThenAnswers({ name: "dca_optimizer", args: { symbol: "ZZQXW" } }) });
    expect(answer.calls).toEqual([{ name: "dca_optimizer", input: { symbol: "ZZQXW" }, output: "No data for ZZQXW", isError: true }]);
    expect(answer.answer).toContain("No data for ZZQXW");
  });

  it("names the model it used: OLLAMA_MODEL's, or the one asked for", async () => {
    vi.stubEnv("OLLAMA_MODEL", "qwen3.5:4b");
    expect((await ask("Hi", { chat: callsThenAnswers() })).model).toBe("qwen3.5:4b");
    expect((await ask("Hi", { chat: callsThenAnswers(), model: "granite4.2:3b" })).model).toBe("granite4.2:3b");
  });

  it("says to start Ollama when it can't be reached, and shows it down", async () => {
    const refused = new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
    await expect(ask("Hi", { chat: failing(refused) })).rejects.toMatchObject({ status: 502, message: expect.stringContaining("Ollama isn't running") });
    expect(ollamaState()).toBe("down");
  });

  it("acts as if Ollama were off when FAIL_SOURCES includes it", async () => {
    vi.stubEnv("FAIL_SOURCES", "ollama");
    const reply = vi.fn(() => new AIMessage("Hi"));
    await expect(ask("Hi", { chat: new ScriptedModel(reply) })).rejects.toMatchObject({ status: 502, message: expect.stringContaining("Ollama isn't running") });
    expect(reply).not.toHaveBeenCalled();
    expect(ollamaState()).toBe("down");
  });

  it("passes on any other failure as Ollama's, with Ollama still up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(ask("Hi", { chat: failing(new Error("boom")) })).rejects.toMatchObject({ status: 502, message: "Ollama couldn't answer: boom" });
    expect(ollamaState()).toBe("ok");
  });

  it("says how to download a missing model, with Ollama still up", async () => {
    const missing = Object.assign(new Error("model 'qwen3.5:2b' not found"), { name: "ResponseError", status_code: 404 });
    await expect(ask("Hi", { chat: failing(missing) })).rejects.toMatchObject({ status: 404, message: expect.stringContaining("ollama pull qwen3.5:2b") });
    expect(ollamaState()).toBe("ok");
  });

  it("gives up on a model that keeps calling tools", async () => {
    let turn = 0;
    const looping = new ScriptedModel(() => new AIMessage({ content: "", tool_calls: [{ name: "thesis_check", args: { symbol: "NVDA" }, id: String(turn++), type: "tool_call" }] }));
    await expect(ask("Hi", { chat: looping })).rejects.toMatchObject({ status: 502, message: expect.stringContaining("kept calling tools") });
  });

  it("reports an empty answer", async () => {
    await expect(ask("Hi", { chat: new ScriptedModel(() => new AIMessage("")) })).rejects.toMatchObject({ status: 502, message: expect.stringContaining("no answer") });
  });

  /** A model that calls a tool and, while answering, runs `then`: a cancel or a timeout mid-answer. */
  const midAnswer = (then: () => void) =>
    new ScriptedModel(() => {
      then();
      return new AIMessage({ content: "", tool_calls: [{ name: "thesis_check", args: { symbol: "NVDA" }, id: "1", type: "tool_call" }] });
    });

  it("stops when the question is cancelled", async () => {
    await expect(ask("Hi", { chat: callsThenAnswers(), signal: AbortSignal.abort() })).rejects.toMatchObject({ status: 499, message: "The question was cancelled." });
  });

  it("stops when the question is cancelled mid-answer, as when the page closes", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const page = new AbortController();
    // Next cancels a closed page's request with its own error, not an AbortError.
    const closed = Object.assign(new Error("The page closed"), { name: "ResponseAborted" });
    await expect(ask("Hi", { chat: midAnswer(() => page.abort(closed)), signal: page.signal })).rejects.toMatchObject({ status: 499, message: "The question was cancelled." });
    expect(error).not.toHaveBeenCalled();
  });

  it("gives up after 4 minutes, even mid-answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const clock = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(clock.signal);
    const late = midAnswer(() => clock.abort(new DOMException("The operation timed out.", "TimeoutError")));
    await expect(ask("Hi", { chat: late })).rejects.toMatchObject({ status: 504, message: expect.stringContaining("more than 4 minutes") });
    expect(timeout).toHaveBeenCalledWith(240_000);
    expect(ollamaState()).toBe("ok");
  });
});

describe("warm", () => {
  it("loads the model with a question's options, or Ollama would load it again for the question", async () => {
    ChatOllama.mockImplementation(function () {
      return callsThenAnswers();
    });
    await ask("Hi");
    expect(ChatOllama).toHaveBeenLastCalledWith(expect.objectContaining({ model: "qwen3.5:2b", baseUrl: "http://127.0.0.1:11434", numCtx: 8192, numGpu: 999 }));
    const ollama = ollamaLoads();
    await warm();
    expect(ollama).toHaveBeenCalledWith("http://127.0.0.1:11434/api/chat", expect.objectContaining({ method: "POST", headers: { "content-type": "application/json" } }));
    // No messages: Ollama only loads the model.
    expect(sentTo(ollama)).toEqual({ model: "qwen3.5:2b", messages: [], stream: false, options: { num_ctx: 8192, num_gpu: 999 } });
  });

  it("follows OLLAMA_URL, OLLAMA_MODEL and OLLAMA_NUM_GPU", async () => {
    vi.stubEnv("OLLAMA_URL", "http://127.0.0.1:11500");
    vi.stubEnv("OLLAMA_MODEL", "qwen3.5:4b");
    vi.stubEnv("OLLAMA_NUM_GPU", "0");
    const ollama = ollamaLoads();
    await warm();
    expect(ollama.mock.lastCall?.[0]).toBe("http://127.0.0.1:11500/api/chat");
    expect(sentTo(ollama)).toMatchObject({ model: "qwen3.5:4b", options: { num_ctx: 8192, num_gpu: 0 } });
  });

  it("waits as long as a question does, since Ollama stops loading when the request is cut short", async () => {
    const clock = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(clock.signal);
    const ollama = ollamaLoads();
    await warm();
    expect(timeout).toHaveBeenCalledWith(240_000);
    expect(ollama.mock.lastCall?.[1].signal).toBe(clock.signal);
  });

  it.each([
    ["an Ollama that's off", () => Promise.reject(new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }))],
    ["a model that isn't downloaded", async () => Response.json({ error: "model 'qwen3.5:2b' not found" }, { status: 404 })],
    ["a load that takes too long", () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"))],
  ])("ignores %s, and leaves it for the question to report", async (_, reply) => {
    const ollama = ollamaLoads(reply);
    await expect(warm()).resolves.toBeUndefined();
    expect(ollama).toHaveBeenCalledOnce();
    expect(ollamaState()).toBe("idle");
  });

  it("leaves a cloud model alone, which would run on ollama.com", async () => {
    vi.stubEnv("OLLAMA_MODEL", "gpt-oss:120b-cloud");
    const ollama = ollamaLoads();
    await warm();
    expect(ollama).not.toHaveBeenCalled();
  });
});

describe("plain", () => {
  it("drops Markdown's marks, and keeps the text and line breaks", () => {
    expect(plain("## Zone\n\nNVDA is in **2X Buy**.\n\n\n*   **Reason:** 44% below\n- falling")).toBe("Zone\n\nNVDA is in 2X Buy.\n\n• Reason: 44% below\n• falling");
  });

  it("leaves a plain answer alone", () => {
    expect(plain("AAPL is up 1.2% at 352.27 USD.")).toBe("AAPL is up 1.2% at 352.27 USD.");
  });
});

describe("POST /api/ask", () => {
  const ANSWER: AskAnswer = { answer: "2X Buy", calls: [], model: "qwen3.5:2b", ms: 5 };
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request("http://localhost:3000/api/ask", { method: "POST", headers: { "content-type": "application/json", host: "localhost:3000", ...headers }, body: JSON.stringify(body) });

  it("answers a question, trimmed", async () => {
    const answer = vi.fn(async () => ANSWER);
    const response = await serveAsk(post({ question: "  NVDA's zone?  " }), answer);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(ANSWER);
    expect(answer).toHaveBeenCalledWith("NVDA's zone?", { signal: expect.any(AbortSignal) });
  });

  it("passes on a model to use, for the evals", async () => {
    const answer = vi.fn(async () => ANSWER);
    await serveAsk(post({ question: "Hi", model: "qwen3.5:4b" }), answer);
    expect(answer).toHaveBeenCalledWith("Hi", { signal: expect.any(AbortSignal), model: "qwen3.5:4b" });
  });

  it.each([[42], [""], ["qwen 3.5"], ["x".repeat(101)]])("rejects the model %j", async (model) => {
    expect((await serveAsk(post({ question: "Hi", model }), async () => ANSWER)).status).toBe(400);
  });

  it("accepts FinTerminal's own pages", async () => {
    expect((await serveAsk(post({ question: "Hi" }, { origin: "http://localhost:3000" }), async () => ANSWER)).status).toBe(200);
  });

  it("turns away other sites, and pages on another port of this PC", async () => {
    expect((await serveAsk(post({ question: "Hi" }, { origin: "https://evil.example" }), async () => ANSWER)).status).toBe(403);
    expect((await serveAsk(post({ question: "Hi" }, { origin: "http://localhost:3100" }), async () => ANSWER)).status).toBe(403);
  });

  it("wants JSON", async () => {
    const form = new Request("http://localhost:3000/api/ask", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "question=Hi" });
    expect((await serveAsk(form, async () => ANSWER)).status).toBe(415);
  });

  it.each([[{}], [{ question: "   " }], [{ question: 42 }], [{ question: "x".repeat(MAX_QUESTION + 1) }]])("rejects %j", async (body) => {
    const response = await serveAsk(post(body), async () => ANSWER);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: expect.any(String) });
  });

  it("loads the model for { warm: true }, then answers with nothing", async () => {
    const ollama = ollamaLoads();
    const answer = vi.fn(async () => ANSWER);
    const response = await serveAsk(post({ warm: true }, { origin: "http://localhost:3000" }), answer);
    expect(response.status).toBe(204);
    expect(ollama).toHaveBeenCalledOnce();
    expect(answer).not.toHaveBeenCalled();
  });

  it("loads the model for FinTerminal's own pages only, and from JSON", async () => {
    const ollama = ollamaLoads();
    expect((await serveAsk(post({ warm: true }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await serveAsk(post({ warm: true }, { origin: "http://localhost:3100" }))).status).toBe(403);
    expect((await serveAsk(post({ warm: true }, { "content-type": "text/plain" }))).status).toBe(415);
    expect(ollama).not.toHaveBeenCalled();
  });

  it("passes on a failure's message and status", async () => {
    const response = await serveAsk(post({ question: "Hi" }), async () => {
      throw new ApiError(502, "Ollama isn't running.");
    });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Ollama isn't running." });
  });
});
