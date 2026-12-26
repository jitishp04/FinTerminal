// The members of the S&P 500 and the Nasdaq-100, for VAL and MAP. Neither source needs a key.
import { ApiError } from "../api";
import { cached } from "../cache";
import type { SectorMember } from "../types";
import { parseNasdaq100, parseSp500 } from "../valuation";

const SP500_PAGE =
  "https://en.wikipedia.org/w/api.php?action=parse&page=List_of_S%26P_500_companies&prop=wikitext&format=json&formatversion=2";
const NASDAQ100_LIST = "https://api.nasdaq.com/api/quote/list-type/nasdaq100";
// Wikipedia asks those using its API to say who they are.
const WIKIPEDIA_HEADERS = { "User-Agent": "FinTerminal/1.0 (personal, non-commercial market terminal)" };
// Members change a few times a year.
const LIST_TTL = 24 * 60 * 60 * 1000;
const TIMEOUT = 15_000;
// A list shorter than these has changed shape, not the index.
const SP500_FLOOR = 450;
const NASDAQ100_FLOOR = 90;

/** A member list, or a message for the panel naming its source. */
async function load<Member>(source: string, url: string, headers: Record<string, string>, parse: (body: unknown) => Member[], floor: number) {
  let body: unknown;
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
    if (!response.ok) throw new Error(`${source} answered ${response.status}`);
    body = await response.json();
  } catch (error) {
    console.error(error);
    throw new ApiError(502, `${source} isn't responding. Retrying…`);
  }
  let members: Member[] = [];
  try {
    members = parse(body);
  } catch {
    // An answer of another shape is caught by the count below.
  }
  if (members.length < floor) throw new ApiError(502, `${source} has ${members.length} members, too few to be the index: its format may have changed.`);
  return members;
}

/** The S&P 500's tickers, as Yahoo writes them. */
export const sp500Members = async () => (await sp500Sectors()).map(({ symbol }) => symbol);

/** The S&P 500's tickers and their sectors, from Wikipedia's list of its companies. */
export function sp500Sectors(): Promise<SectorMember[]> {
  return cached("index-members:sp500", LIST_TTL, () =>
    load("Wikipedia's S&P 500 list", SP500_PAGE, WIKIPEDIA_HEADERS, (body) => parseSp500((body as { parse: { wikitext: string } }).parse.wikitext), SP500_FLOOR),
  );
}

/** The Nasdaq-100's tickers, from Nasdaq's own list. */
export function nasdaq100Members(): Promise<string[]> {
  return cached("index-members:nasdaq100", LIST_TTL, () => load("Nasdaq's Nasdaq-100 list", NASDAQ100_LIST, {}, parseNasdaq100, NASDAQ100_FLOOR));
}
