import { describe, expect, it } from "vitest";
import { readAnswer } from "./local.mjs";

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
