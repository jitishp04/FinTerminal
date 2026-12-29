import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "../cache";
import { largeUsShares, nasdaq100Members, sp500Members, sp500Sectors, stockholmShares } from "./indexMembers";

const answer = (status: number, body: unknown) => ({ ok: status === 200, status, json: async () => body });
// Wikipedia's API wraps the page's wikitext.
const wikipedia = (count: number) => ({
  parse: { wikitext: Array.from({ length: count }, (_, i) => `|| {{NyseSymbol|T${i}}}`).join("\n|-\n") },
});
const nasdaq = (count: number) => ({ data: { data: { rows: Array.from({ length: count }, (_, i) => ({ symbol: `N${i}` })) } } });

let fetched: ReturnType<typeof vi.fn>;

beforeEach(() => {
  clearCache();
  fetched = vi.fn();
  vi.stubGlobal("fetch", fetched);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sp500Members", () => {
  it("reads the list from Wikipedia's API, naming the app as Wikipedia asks", async () => {
    fetched.mockResolvedValue(answer(200, wikipedia(503)));

    const members = await sp500Members();

    expect(members).toHaveLength(503);
    const [url, init] = fetched.mock.calls[0];
    expect(url).toContain("en.wikipedia.org/w/api.php");
    expect(url).toContain("List_of_S%26P_500_companies");
    expect((init as RequestInit).headers).toMatchObject({ "User-Agent": expect.stringContaining("FinTerminal") });
  });

  it("asks once a day, not on every load, for the tickers and the sectors together", async () => {
    fetched.mockResolvedValue(answer(200, wikipedia(503)));

    await sp500Members();
    await sp500Sectors();

    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("refuses a list too short to be the index, as when the page changes shape", async () => {
    fetched.mockResolvedValue(answer(200, wikipedia(12)));

    await expect(sp500Members()).rejects.toMatchObject({ status: 502, message: expect.stringContaining("12 members") });
  });

  it("says Wikipedia isn't responding when it fails", async () => {
    fetched.mockResolvedValue(answer(503, {}));

    await expect(sp500Members()).rejects.toMatchObject({ status: 502, message: "Wikipedia's S&P 500 list isn't responding. Retrying…" });
  });

  it("tries again after a failure, rather than keeping it", async () => {
    fetched.mockResolvedValueOnce(answer(503, {})).mockResolvedValueOnce(answer(200, wikipedia(503)));

    await expect(sp500Members()).rejects.toThrow();
    expect(await sp500Members()).toHaveLength(503);
  });
});

describe("nasdaq100Members", () => {
  it("reads the list from Nasdaq's API with a plain request", async () => {
    fetched.mockResolvedValue(answer(200, nasdaq(101)));

    expect(await nasdaq100Members()).toHaveLength(101);
    expect(fetched.mock.calls[0][0]).toBe("https://api.nasdaq.com/api/quote/list-type/nasdaq100");
  });

  it("refuses a list too short to be the index", async () => {
    fetched.mockResolvedValue(answer(200, { status: { rCode: 400 } }));

    await expect(nasdaq100Members()).rejects.toMatchObject({ status: 502, message: expect.stringContaining("0 members") });
  });

  it("says Nasdaq isn't responding when the request fails", async () => {
    fetched.mockRejectedValue(new TypeError("fetch failed"));

    await expect(nasdaq100Members()).rejects.toMatchObject({ status: 502, message: "Nasdaq's Nasdaq-100 list isn't responding. Retrying…" });
  });
});

describe("whole markets", () => {
  const list = (count: number, more = {}) => Array.from({ length: count }, (_, i) => ({ symbol: `N${i}`, name: "Common Stock", marketCap: "6000000000.00", ...more }));

  it("reads each from Nasdaq's lists, once a day", async () => {
    fetched.mockImplementation(async (url: string) => answer(200, { data: url.includes("nordic") ? { instrumentListing: { rows: list(300) } } : { rows: list(700) } }));
    expect(await stockholmShares()).toHaveLength(300);
    expect((await largeUsShares()).slice(0, 2)).toEqual(["N0", "N1"]);
    await stockholmShares();
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("names the list that fails, or has changed shape", async () => {
    fetched.mockResolvedValueOnce(answer(503, {}));
    await expect(stockholmShares()).rejects.toThrow("Nasdaq's Stockholm list isn't responding");
    fetched.mockResolvedValueOnce(answer(200, { data: { rows: list(700, { marketCap: "9" }) } }));
    await expect(largeUsShares()).rejects.toThrow("Nasdaq's list of US stocks has 0 members");
  });
});
