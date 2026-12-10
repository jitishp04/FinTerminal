import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askLocal, ensureOllama, readAnswer } from "./local.mjs";

// No test starts a real Ollama.
const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  spawn.mockReset();
});

// An answer /api/ask gave on 10 December 2026, cut down: what the eval reads from it.
const RECORDED = {
  answer: "NVDA's DCA zone this month is 2X Buy.\n\nWhy:\n• It is 44.5% below its 52-week high, deeper than 84% of its month-ends since 1999.",
  calls: [
    {
      name: "dca_optimizer",
      input: { symbol: "NVDA" },
      output: { symbol: "NVDA", thisMonth: { month: "2026-12", zone: "2X Buy", multiple: 2, belowHigh52wPct: 44.5 } },
      isError: false,
    },
  ],
  model: "qwen3.5:2b",
  ms: 13279,
};

describe("readAnswer", () => {
  it("reads an answer as a run, with its calls as the graders take them", () => {
    expect(readAnswer(200, RECORDED)).toEqual({ model: "qwen3.5:2b", answer: RECORDED.answer, calls: RECORDED.calls, ms: 13279, failed: undefined });
  });

  it("fails the run with ASK's own message", () => {
    expect(readAnswer(502, { error: "Ollama isn't running. Start it from the Start menu (Ollama), then ask again." })).toEqual({
      answer: "",
      calls: [],
      failed: "Ollama isn't running. Start it from the Start menu (Ollama), then ask again.",
    });
  });

  it("fails a run with no readable answer", () => {
    expect(readAnswer(404, undefined).failed).toBe("/api/ask answered 404");
    expect(readAnswer(200, { error: "odd" }).failed).toBe("odd");
  });
});

describe("askLocal", () => {
  it("asks /api/ask, with the server's own model unless one is given", async () => {
    const fetch = vi.fn(async () => Response.json({ answer: "2X Buy", calls: [], model: "qwen3.5:2b", ms: 5 }));
    vi.stubGlobal("fetch", fetch);
    expect(await askLocal("http://localhost:3000", "Hi", undefined, 1000)).toMatchObject({ answer: "2X Buy", failed: undefined });
    expect(String(fetch.mock.calls[0][0])).toBe("http://localhost:3000/api/ask");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ question: "Hi" });
    await askLocal("http://localhost:3000", "Hi", "qwen3.5:4b", 1000);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ question: "Hi", model: "qwen3.5:4b" });
  });

  it("says when FinTerminal can't be asked", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    expect(await askLocal("http://localhost:3000", "Hi", undefined, 1000)).toEqual({ answer: "", calls: [], failed: "Couldn't ask http://localhost:3000: fetch failed" });
  });
});

describe("ensureOllama", () => {
  const OLLAMA = "http://127.0.0.1:11434";
  /** fetch for an Ollama that answers from its `from`th check on. */
  const upFrom = (from) => {
    let checks = 0;
    return vi.fn(async () => (++checks < from ? Promise.reject(new TypeError("fetch failed")) : Response.json({ version: "0.40.21" })));
  };
  const serving = () => Object.assign(new EventEmitter(), { kill: vi.fn() });

  it("leaves an Ollama that's running alone, and stops nothing", async () => {
    vi.stubGlobal("fetch", upFrom(1));
    (await ensureOllama(OLLAMA))();
    expect(spawn).not.toHaveBeenCalled();
  });

  it("starts `ollama serve` when Ollama is off, and stops only that afterwards", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const child = serving();
    spawn.mockReturnValue(child);
    vi.stubGlobal("fetch", upFrom(2));
    const stop = await ensureOllama(OLLAMA);
    expect(spawn).toHaveBeenCalledOnce();
    expect(spawn).toHaveBeenCalledWith("ollama", ["serve"], expect.objectContaining({ windowsHide: true }));
    expect(child.kill).not.toHaveBeenCalled();
    stop();
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it("says how to get Ollama when `ollama serve` can't start", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    const child = serving();
    spawn.mockImplementation(() => {
      queueMicrotask(() => child.emit("error", new Error("spawn ollama ENOENT")));
      return child;
    });
    vi.stubGlobal("fetch", upFrom(Infinity));
    const failed = expect(ensureOllama(OLLAMA)).rejects.toThrow("Install Ollama");
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
    expect(child.kill).toHaveBeenCalled();
  });
});
