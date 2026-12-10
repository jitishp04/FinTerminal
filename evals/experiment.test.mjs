import { describe, expect, it } from "vitest";
import { gitState, hashOf, toolsHash } from "./experiment.mjs";

describe("fingerprints", () => {
  const thesis = { name: "thesis_check", description: "THS", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } };
  const dca = { name: "dca_optimizer", description: "DCA", inputSchema: { type: "object" } };

  it("are short and stable", () => {
    expect(hashOf("prompt")).toMatch(/^[0-9a-f]{12}$/);
    expect(hashOf("prompt")).toBe(hashOf("prompt"));
    expect(hashOf("prompt")).not.toBe(hashOf("prompt."));
  });

  it("see a tool's description or schema change, not the order or other fields", () => {
    expect(toolsHash([thesis, dca])).toBe(toolsHash([dca, { ...thesis, annotations: {} }]));
    expect(toolsHash([thesis, dca])).not.toBe(toolsHash([thesis, { ...dca, description: "DCA zones" }]));
    expect(toolsHash([thesis, dca])).not.toBe(toolsHash([thesis, { ...dca, inputSchema: { type: "object", required: ["symbol"] } }]));
  });
});

describe("gitState", () => {
  it("gives this checkout's commit", () => {
    expect(gitState(process.cwd())).toMatchObject({ commit: expect.stringMatching(/^[0-9a-f]{7,}$/), dirty: expect.any(Boolean) });
  });

  it("gives nothing outside git", () => {
    expect(gitState("C:/")).toEqual({ commit: undefined, dirty: undefined });
  });
});
