import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HELD_OUT, QUESTIONS } from "./retrieval-questions.mjs";
import { against, places, score } from "./retrieval.mjs";

const entry = (symbol, text) => ({ symbol, name: symbol, form: "10-K", filed: "2026-02-20", section: null, text, url: "https://www.sec.gov/a.htm" });

describe("places", () => {
  const entries = [entry("KO", "Water scarcity could limit production."), entry("KO", "Droughts are covered elsewhere."), entry("PEP", "Water scarcity is a risk.")];

  it("finds where the right passage comes among the company's own, for Claude's query and for the question", () => {
    expect(places(entries, [{ id: "drought", symbol: "KO", question: "Could droughts hurt?", query: "water scarcity", answer: /Water scarcity/ }])).toEqual([{ id: "drought", symbol: "KO", query: 1, question: null }]);
  });

  it("stops if a question has no answer in the filings, rather than score it as missed", () => {
    expect(() => places(entries, [{ id: "tax", symbol: "PEP", question: "Tax?", query: "tax", answer: /tax court/ }])).toThrow("No passage answers tax");
  });
});

describe("scores", () => {
  const found = [{ id: "a", query: 1, question: null }, { id: "b", query: 2, question: 6 }, { id: "c", query: 10, question: 1 }, { id: "d", query: null, question: 1 }];

  it("counts the answers in the top 5, and averages 1 / their place", () => {
    expect(score(found, "query")).toEqual({ hits: 2, n: 4, mrr: 0.4 });
    expect(score(found, "question").hits).toBe(2);
  });

  it("names what a change found and lost, and leaves out questions that are new", () => {
    const now = [{ id: "a", query: 6 }, { id: "b", query: 1 }, { id: "c", query: 5 }, { id: "new", query: 1 }];
    expect(against(found, now)).toEqual({ gained: ["c"], lost: ["a"] });
  });
});

describe("the questions", () => {
  it("are sixty, half of them on held-out companies, each with Claude's query and a saved score", () => {
    expect(new Set(QUESTIONS.map(({ id }) => id)).size).toBe(60);
    expect(QUESTIONS.filter(({ symbol }) => HELD_OUT.includes(symbol))).toHaveLength(30);
    expect(QUESTIONS.every(({ query }) => query)).toBe(true);
    const saved = JSON.parse(readFileSync(new URL("retrieval-baseline.json", import.meta.url), "utf8"));
    expect(saved.map(({ id }) => id)).toEqual(QUESTIONS.map(({ id }) => id));
  });
});
