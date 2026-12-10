// ASK's agent: a small model on this PC, run by Ollama, answering with FinTerminal's thesis_check and dca_optimizer
// tools, as a LangGraph graph (askGraph). Server code only. Nothing leaves the PC: the model is local, and LangChain's
// LangSmith tracing is forced off below.
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { SystemMessage } from "@langchain/core/messages";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { ToolNode, toolsCondition } from "@langchain/langgraph/prebuilt";
import { ChatOllama } from "@langchain/ollama";
import { tool } from "langchain";
import PROMPT from "./agent-prompt.json";
import { ApiError, respond } from "./api";
import { isLocalOrigin, runTool, type Tool } from "./mcp";
import { TOOLS } from "./mcpTools";
import { tracked } from "./providers/health";
import { type AskAnswer, type AskCall, MAX_QUESTION } from "./types";

// LangChain sends traces to LangSmith when any of these is "true", e.g. set for another project.
for (const name of ["LANGSMITH_TRACING", "LANGSMITH_TRACING_V2", "LANGCHAIN_TRACING", "LANGCHAIN_TRACING_V2"]) process.env[name] = "false";

/** The tools ASK may call: THS and DCA only, so a small model chooses between two. */
export const ASK_TOOLS = TOOLS.filter(({ name }) => name === "thesis_check" || name === "dca_optimizer");

/** The first answer after sign-in loads the model from disk, which once took 3 minutes. */
const TIMEOUT_MS = 4 * 60_000;
/** Model and tool steps before giving up: two tool calls and an answer take about five. */
const MAX_STEPS = 12;
/** The model's context length. Warming it up uses the same, or Ollama would load it again for the question. */
const NUM_CTX = 8192;

/** ASK's settings, all optional in .env.local. None is a secret. */
export function settings() {
  return {
    model: process.env.OLLAMA_MODEL || "qwen3.5:2b",
    url: process.env.OLLAMA_URL || "http://127.0.0.1:11434",
    // How many of the model's layers go on the GPU. All of the default model fits a 4 GB card, but left to itself
    // Ollama keeps a third of it on the CPU, which answers at about 60% of the speed. 0 runs it on the CPU alone.
    numGpu: process.env.OLLAMA_NUM_GPU ? Number(process.env.OLLAMA_NUM_GPU) : 999,
  };
}

/** The agent's instructions, shared with the Claude evals, for `today`. */
export function systemPrompt(today = new Date()): string {
  const date = today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return PROMPT.join("\n").replace("{today}", date);
}

/** One of FinTerminal's tools as a LangChain tool, recording each call into `calls`. */
function asLangChain(each: Tool, calls: AskCall[]) {
  return tool(
    async (input: Record<string, unknown>) => {
      const { output, text, isError } = await runTool(each, input);
      calls.push({ name: each.name, input, output, isError });
      return text;
    },
    { name: each.name, description: each.description, schema: each.inputSchema },
  );
}

/** Ollama's chat model, with the answers kept steady (temperature 0) and thinking off: it doubles the time. */
function ollama(model: string): ChatOllama {
  const { url, numGpu } = settings();
  return new ChatOllama({ model, baseUrl: url, temperature: 0, think: false, numCtx: NUM_CTX, numGpu });
}

/**
 * ASK's graph: the model answers, or asks for tools; the tools run and hand their results back to the model; it ends
 * when the model answers without asking for one.
 *
 *     START → model ⇄ tools
 *               ↓
 *              END
 *
 * The run's config reaches the model, so cancelling the question cancels Ollama's answer too.
 */
export function askGraph(chat: BaseChatModel, tools: StructuredToolInterface[], instructions: string) {
  if (!chat.bindTools) throw new Error("ASK needs a chat model that can call tools.");
  const model = chat.bindTools(tools);
  return new StateGraph(MessagesAnnotation)
    .addNode("model", async ({ messages }, config) => ({ messages: [await model.invoke([new SystemMessage(instructions), ...messages], config)] }))
    .addNode("tools", new ToolNode(tools))
    .addEdge(START, "model")
    .addConditionalEdges("model", toolsCondition, ["tools", END])
    .addEdge("tools", "model")
    .compile();
}

/** An Ollama model name, e.g. `qwen3.5:2b` or `library/qwen3.5:4b`. */
const MODEL_NAME = /^[\w.:/-]{1,100}$/;
/** Ollama's cloud models, e.g. `gpt-oss:120b-cloud`, which run on ollama.com rather than this PC. */
const CLOUD = /[:-]cloud$/i;

const OFF = "Ollama isn't running. Start it from the Start menu (Ollama), then ask again.";

const unreachable = (error: unknown) => error instanceof Error && (error.cause as { code?: string } | undefined)?.code === "ECONNREFUSED";

/** A failure after Ollama answered, as a message the panel shows as it is. */
function explain(error: unknown, model: string): ApiError {
  if (error instanceof ApiError) return error;
  const { name, message, status_code } = error as { name?: string; message?: string; status_code?: number };
  if (status_code === 404) return new ApiError(404, `The model ${model} isn't downloaded. Run \`ollama pull ${model}\` in a terminal, then ask again.`);
  if (name === "GraphRecursionError") return new ApiError(502, "The model kept calling tools without answering. Try asking more simply.");
  console.error(error);
  return new ApiError(502, `Ollama couldn't answer: ${message ?? "unknown error"}`);
}

/** The model's Markdown as plain text for the panel: no bold markers or heading marks, and • for bullets. */
export function plain(markdown: string): string {
  return markdown
    .replace(/\*\*|__/g, "")
    .replace(/^#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*[*-][ \t]+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The text of a model message, whose content is a string or a list of parts. */
const textOf = (content: unknown): string =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => (typeof part === "string" ? part : (part?.text ?? ""))).join("") : "";

/**
 * Answers one question with the local model and the two tools. `model` overrides OLLAMA_MODEL, as the evals do to
 * compare models. `chat` replaces Ollama in tests.
 */
export async function ask(
  question: string,
  { chat, signal, model = settings().model }: { chat?: BaseChatModel; signal?: AbortSignal; model?: string } = {},
): Promise<AskAnswer> {
  if (CLOUD.test(model)) throw new ApiError(400, `${model} runs on ollama.com, not this PC. ASK only uses local models.`);
  const started = Date.now();
  const calls: AskCall[] = [];
  const graph = askGraph(chat ?? ollama(model), ASK_TOOLS.map((each) => asLangChain(each, calls)), systemPrompt());
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  // Only an Ollama that can't be reached counts against it in the status bar. Any other failure means it answered.
  const outcome = await tracked("ollama", async () => {
    try {
      const { messages } = await graph.invoke(
        { messages: [{ role: "user", content: question }] },
        { recursionLimit: MAX_STEPS, signal: signal ? AbortSignal.any([signal, timeout]) : timeout },
      );
      return { messages };
    } catch (error) {
      if (unreachable(error)) throw new ApiError(502, OFF);
      return { error };
    }
  }).catch(() => {
    // FAIL_SOURCES=ollama fails here, and reads as an Ollama that's off.
    throw new ApiError(502, OFF);
  });
  if ("error" in outcome) {
    // Told by the signals, not the error: LangChain throws a signal's reason, and Next's for a closed page is its own.
    if (timeout.aborted) throw new ApiError(504, "The model took more than 4 minutes to answer. Try again.");
    if (signal?.aborted) throw new ApiError(499, "The question was cancelled.");
    throw explain(outcome.error, model);
  }
  const answer = plain(textOf(outcome.messages.at(-1)?.content));
  if (!answer) throw new ApiError(502, "The model gave no answer. Try asking again.");
  return { answer, calls, model, ms: Date.now() - started };
}

/**
 * Loads OLLAMA_MODEL into memory as the ASK panel opens, so the first question in a while doesn't wait for it: about
 * 8 s, or minutes after sign-in. Its options match `ollama()`'s, or Ollama would load it again for the question. Never
 * throws: a question reports an Ollama that's off.
 */
export async function warm(): Promise<void> {
  const { model, url, numGpu } = settings();
  if (CLOUD.test(model)) return;
  try {
    const response = await fetch(new URL("/api/chat", url).href, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // No messages: Ollama only loads the model.
      body: JSON.stringify({ model, messages: [], stream: false, options: { num_ctx: NUM_CTX, num_gpu: numGpu } }),
      // Ollama stops loading when the request is cut short, so this waits as long as a question does.
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.text();
  } catch {
    // Off, or too slow: the question says so.
  }
}

/**
 * Answers one POST to /api/ask, `{ question, model? }`, from this PC only. `model` is for the evals: the panel leaves
 * it out, for OLLAMA_MODEL's. `{ warm: true }`, from the panel as it opens, loads the model and answers with nothing.
 * `answer` replaces `ask` in tests.
 */
export async function serveAsk(request: Request, answer: typeof ask = ask): Promise<Response> {
  if (!isLocalOrigin(request.headers.get("origin"), request.headers.get("host"))) return Response.json({ error: "Only FinTerminal on this PC may ask." }, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: 'Send JSON: { "question": "…" }' }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => undefined);
  if (typeof body === "object" && body !== null && "warm" in body && body.warm === true) {
    await warm();
    return new Response(null, { status: 204 });
  }
  return respond(async () => {
    const raw = typeof body === "object" && body !== null && "question" in body ? body.question : undefined;
    const question = typeof raw === "string" ? raw.trim() : "";
    if (!question) throw new ApiError(400, "Ask a question, e.g. What's NVDA's DCA zone this month?");
    if (question.length > MAX_QUESTION) throw new ApiError(400, `Keep the question under ${MAX_QUESTION} characters.`);
    const model = typeof body === "object" && body !== null && "model" in body ? body.model : undefined;
    if (model === undefined) return answer(question, { signal: request.signal });
    if (typeof model !== "string" || !MODEL_NAME.test(model)) throw new ApiError(400, "model must be an Ollama model name, e.g. qwen3.5:4b");
    return answer(question, { signal: request.signal, model });
  });
}
