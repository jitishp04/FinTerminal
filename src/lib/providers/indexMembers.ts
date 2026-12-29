// The members of the S&P 500 and the Nasdaq-100, for VAL and MAP, and the stocks on whole markets, for the Signals tab. No source needs a key.
import { ApiError } from "../api";
import { cached } from "../cache";
import { parseLargeUs, parseStockholm } from "../listedShares";
import type { SectorMember } from "../types";
import { parseNasdaq100, parseSp500 } from "../valuation";

const SP500_PAGE =
  "https://en.wikipedia.org/w/api.php?action=parse&page=List_of_S%26P_500_companies&prop=wikitext&format=json&formatversion=2";
const NASDAQ100_LIST = "https://api.nasdaq.com/api/quote/list-type/nasdaq100";
const US_LIST = "https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true";
const STOCKHOLM_LIST = "https://api.nasdaq.com/api/nordic/screener/shares?category=MAIN_MARKET&tableonly=true&market=STO";
// Wikipedia asks those using its API to say who they are.
const WIKIPEDIA_HEADERS = { "User-Agent": "FinTerminal/1.0 (personal, non-commercial market terminal)" };
// Members change a few times a year.
const LIST_TTL = 24 * 60 * 60 * 1000;
const TIMEOUT = 15_000;
// A list shorter than these has changed shape, not the index or the market.
const SP500_FLOOR = 450;
const NASDAQ100_FLOOR = 90;
const US_FLOOR = 600;
const STOCKHOLM_FLOOR = 250;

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
  if (members.length < floor) throw new ApiError(502, `${source} has ${members.length} members, too few to be all of them: its format may have changed.`);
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

/** The shares of the large companies on the US exchanges, those in the S&P 500 too, from Nasdaq's stock screener. */
export function largeUsShares(): Promise<string[]> {
  return cached("listed-shares:us", LIST_TTL, () => load("Nasdaq's list of US stocks", US_LIST, {}, parseLargeUs, US_FLOOR));
}

/** The shares on Stockholm's main market, from Nasdaq's own list. */
export function stockholmShares(): Promise<string[]> {
  return cached("listed-shares:stockholm", LIST_TTL, () => load("Nasdaq's Stockholm list", STOCKHOLM_LIST, {}, parseStockholm, STOCKHOLM_FLOOR));
}
