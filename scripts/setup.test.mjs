import { describe, expect, it, vi } from "vitest";
import { checkKey, firstFreePort, mergeEnv, readEnv } from "./setup.mjs";

const answer = (status) => vi.fn(async () => new Response("{}", { status }));
const SECRET = "abc123secret";

describe("checkKey", () => {
  it("checks the SEC User-Agent by sending it", async () => {
    const fetch = answer(200);
    expect(await checkKey("SEC_USER_AGENT", "FinTerminal Jane Doe jane@example.com", fetch)).toEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://www.sec.gov/files/company_tickers.json");
    expect(init.headers).toEqual({ "User-Agent": "FinTerminal Jane Doe jane@example.com" });
  });

  it("refuses a User-Agent with no email without asking the SEC", async () => {
    const fetch = answer(200);
    const { ok, reason } = await checkKey("SEC_USER_AGENT", "Jane Doe", fetch);
    expect(ok).toBe(false);
    expect(reason).toMatch(/email/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends FRED's and Finnhub's keys the way the app does", async () => {
    const fetch = answer(200);
    await checkKey("FRED_API_KEY", SECRET, fetch);
    await checkKey("FINNHUB_API_KEY", SECRET, fetch);
    expect(fetch.mock.calls[0][0]).toMatch(/^https:\/\/api\.stlouisfed\.org\/fred\/series\?.*api_key=abc123secret/);
    expect(fetch.mock.calls[1][0]).toMatch(/^https:\/\/finnhub\.io\/api\/v1\/quote\?.*token=abc123secret/);
  });

  it.each([
    ["FRED_API_KEY", 400],
    ["FINNHUB_API_KEY", 401],
    ["FINNHUB_API_KEY", 403],
    ["SEC_USER_AGENT", 403],
  ])("calls %s wrong when it answers %i, without repeating the key", async (name, status) => {
    const value = name === "SEC_USER_AGENT" ? `x ${SECRET}@example.com` : SECRET;
    const { ok, reason } = await checkKey(name, value, answer(status));
    expect(ok).toBe(false);
    expect(reason).not.toContain(SECRET);
  });

  it("says it couldn't check, rather than calling the key wrong, when there's no answer or a server error", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect((await checkKey("FRED_API_KEY", SECRET, offline)).ok).toBeUndefined();
    const busy = await checkKey("FINNHUB_API_KEY", SECRET, answer(503));
    expect(busy.ok).toBeUndefined();
    expect(busy.reason).toContain("503");
  });
});

describe("readEnv", () => {
  it("finds the keys that are set, without quotes, and leaves empty ones out", () => {
    const text = '# FRED\nFRED_API_KEY=\nSEC_USER_AGENT="FinTerminal Jane Doe jane@example.com"\r\n FINNHUB_API_KEY = abc \n';
    expect(readEnv(text)).toEqual({ SEC_USER_AGENT: "FinTerminal Jane Doe jane@example.com", FINNHUB_API_KEY: "abc" });
  });

  it("ignores a key that's only mentioned in a comment", () => {
    expect(readEnv("# FRED_API_KEY=abc\n")).toEqual({});
  });
});

describe("mergeEnv", () => {
  const example = "# FRED: https://fred.stlouisfed.org\nFRED_API_KEY=\n\n# Finnhub\nFINNHUB_API_KEY=old\n# BRIEF_MODEL=sonnet\n";

  it("sets each value on its own line, keeping every other line", () => {
    expect(mergeEnv(example, { FRED_API_KEY: "new", FINNHUB_API_KEY: "newer" })).toBe(
      "# FRED: https://fred.stlouisfed.org\nFRED_API_KEY=new\n\n# Finnhub\nFINNHUB_API_KEY=newer\n# BRIEF_MODEL=sonnet\n",
    );
  });

  it("adds a key the file doesn't have at the end", () => {
    expect(mergeEnv("FRED_API_KEY=a\r\n\r\n", { SEC_USER_AGENT: "Jane jane@example.com" })).toBe("FRED_API_KEY=a\nSEC_USER_AGENT=Jane jane@example.com\n");
  });

  it("leaves the file as it was when nothing changes", () => {
    expect(mergeEnv(example, {})).toBe(example);
  });
});

describe("firstFreePort", () => {
  it("skips taken ports", async () => {
    expect(await firstFreePort(async (port) => port === 3002)).toBe(3002);
  });

  it("gives up after ten", async () => {
    await expect(firstFreePort(async () => false)).rejects.toThrow("3000 to 3009");
  });
});
