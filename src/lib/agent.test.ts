import { AIMessage, FakeToolCallingModel } from "langchain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { ask, ASK_TOOLS, plain, serveAsk, systemPrompt } from "./agent";
import { health, resetHealth } from "./providers/health";
import { type AskAnswer, MAX_QUESTION } from "./types";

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

beforeEach(() => {
  vi.stubEnv("FAIL_SOURCES", "");
  vi.stubEnv("OLLAMA_MODEL", "");
  resetHealth();
});

afterEach(() => vi.unstubAllEnvs());

describe("the agent's setup", () => {
  it("offers only the thesis check and DCA", () => {
    expect(ASK_TOOLS.map(({ name }) => name)).toEqual(["thesis_check", "dca_optimizer"]);
  });

  it("dates its instructions", () => {
    const prompt = systemPrompt(new Date(Date.UTC(2026, 11, 10, 12)));
    expect(prompt).toContain("Today is 10 December 2026.");
    expect(prompt).not.toContain("{today}");
    expect(prompt).toContain("personal investment advice");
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

  it("stops when the question is cancelled", async () => {
    await expect(ask("Hi", { chat: callsThenAnswers(), signal: AbortSignal.abort() })).rejects.toMatchObject({ message: "The question was cancelled." });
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
    new Request("http://localhost:3000/api/ask", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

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

  it("turns away other sites", async () => {
    const response = await serveAsk(post({ question: "Hi" }, { origin: "https://evil.example" }), async () => ANSWER);
    expect(response.status).toBe(403);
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

  it("passes on a failure's message and status", async () => {
    const response = await serveAsk(post({ question: "Hi" }), async () => {
      throw new ApiError(502, "Ollama isn't running.");
    });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Ollama isn't running." });
  });
});
