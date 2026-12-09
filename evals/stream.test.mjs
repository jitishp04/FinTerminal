import { describe, expect, it } from "vitest";
import { readRun } from "./stream.mjs";

const init = { type: "system", subtype: "init", model: "claude-opus-5-5", tools: ["mcp__finterminal__quote"] };
const toolUse = (id, name, input) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name: `mcp__finterminal__${name}`, input }] } });
const toolResult = (id, content, isError = false) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error: isError }] } });
const result = (text, more = {}) => ({ type: "result", subtype: "success", is_error: false, result: text, num_turns: 2, duration_ms: 9_500, ...more });

describe("readRun", () => {
  it("pairs each tool call with its parsed answer, and takes the final answer, model and timings", () => {
    const run = readRun([
      init,
      toolUse("t1", "quote", { symbols: ["AAPL"] }),
      toolResult("t1", [{ type: "text", text: '{"quotes":[{"symbol":"AAPL","price":352.27}]}' }]),
      { type: "assistant", message: { content: [{ type: "text", text: "Apple is at $352.27." }] } },
      result("Apple is at $352.27."),
    ]);
    expect(run).toEqual({
      model: "claude-opus-5-5",
      answer: "Apple is at $352.27.",
      calls: [{ name: "quote", input: { symbols: ["AAPL"] }, output: { quotes: [{ symbol: "AAPL", price: 352.27 }] }, isError: false }],
      turns: 2,
      ms: 9_500,
      failed: undefined,
    });
  });

  it("keeps a tool's error text as it is", () => {
    const run = readRun([init, toolUse("t1", "thesis_check", { symbol: "ZZQXW" }), toolResult("t1", "No data for ZZQXW", true), result("No data.")]);
    expect(run.calls[0]).toMatchObject({ output: "No data for ZZQXW", isError: true });
  });

  it("reports a run that failed, such as one that couldn't sign in, or one with no result", () => {
    expect(readRun([init, result("Failed to authenticate", { is_error: true })]).failed).toBe("Failed to authenticate");
    expect(readRun([init]).failed).toBe("Claude Code ended without a result");
  });
});
