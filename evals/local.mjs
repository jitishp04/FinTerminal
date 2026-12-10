// The local agent for `npm run eval`: FinTerminal's ASK, asked over HTTP at /api/ask as its panel asks, so the eval
// tests the real path. Plain JavaScript that never imports LangChain: the model runs inside FinTerminal.
import { spawn } from "node:child_process";

/** A run from /api/ask's answer, in the shape stream.mjs's readRun gives a Claude run. */
export function readAnswer(status, body) {
  if (status !== 200 || typeof body?.answer !== "string") {
    return { answer: "", calls: [], failed: typeof body?.error === "string" ? body.error : `/api/ask answered ${status}` };
  }
  return { model: body.model, answer: body.answer, calls: Array.isArray(body.calls) ? body.calls : [], ms: body.ms, failed: undefined };
}

/** Asks ASK at `url` one question, with `model` instead of the server's own if given. */
export async function askLocal(url, question, model, timeout) {
  try {
    const response = await fetch(new URL("/api/ask", url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(model ? { question, model } : { question }),
      signal: AbortSignal.timeout(timeout),
    });
    return readAnswer(response.status, await response.json().catch(() => undefined));
  } catch (error) {
    return { answer: "", calls: [], failed: `Couldn't ask ${url}: ${error.message}` };
  }
}

/** Whether FinTerminal at `url` has ASK: an empty question gets a 400 from it, and a 404 from an older build. */
export async function hasAsk(url) {
  const response = await fetch(new URL("/api/ask", url), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  return response.status === 400;
}

async function answers(ollamaUrl) {
  try {
    return (await fetch(new URL("/api/version", ollamaUrl), { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

/**
 * Makes sure Ollama answers at `ollamaUrl`, starting `ollama serve` for the run if it doesn't. Returns a function that
 * stops what it started, and nothing else.
 */
export async function ensureOllama(ollamaUrl) {
  if (await answers(ollamaUrl)) return () => {};
  console.log("Ollama isn't answering, so this run starts `ollama serve` and stops it afterwards.");
  const child = spawn("ollama", ["serve"], { stdio: "ignore", windowsHide: true });
  let failed = false;
  child.on("error", () => (failed = true));
  for (let second = 0; second < 30 && !failed; second++) {
    if (await answers(ollamaUrl)) return () => child.kill();
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  child.kill();
  throw new Error("Ollama isn't running, and `ollama serve` couldn't start it. Install Ollama (see the README's \"Using ASK\"), or start it from the Start menu.");
}
