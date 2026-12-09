// Reads a Claude Code run from its stream of JSON events (`claude -p --output-format stream-json --verbose`).

const PREFIX = "mcp__finterminal__";

/** A tool result's text. */
const textOf = (content) => (typeof content === "string" ? content : (content ?? []).map((block) => block.text ?? "").join(""));

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** The run's answer, tool calls, model and timings, from Claude Code's stream of JSON events. */
export function readRun(events) {
  const calls = new Map();
  let model, result;
  for (const event of events) {
    if (event.type === "system" && event.subtype === "init") model = event.model;
    if (event.type === "assistant") {
      for (const block of event.message?.content ?? []) {
        if (block.type === "tool_use") calls.set(block.id, { name: block.name.replace(PREFIX, ""), input: block.input ?? {}, output: undefined, isError: false });
      }
    }
    if (event.type === "user" && Array.isArray(event.message?.content)) {
      for (const block of event.message.content) {
        const call = block.type === "tool_result" && calls.get(block.tool_use_id);
        if (call) Object.assign(call, { output: parse(textOf(block.content)), isError: Boolean(block.is_error) });
      }
    }
    if (event.type === "result") result = event;
  }
  const failed = !result ? "Claude Code ended without a result" : result.is_error || result.subtype !== "success" ? result.result || result.subtype : undefined;
  return { model, answer: result?.result ?? "", calls: [...calls.values()], turns: result?.num_turns, ms: result?.duration_ms, failed };
}
