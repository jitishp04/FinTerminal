// How markets are doing, in a sentence a region, for the top of Markets. Pure.
import { localDate } from "./changes";
import { formatPercent } from "./format";
import { SECTORS, WORLD_INDICES } from "./monitors";
import type { Quote } from "./types";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "is up", or for prices from another day than `now`'s, "was up on 22 Dec". */
function saying(quotes: Quote[], now: Date) {
  const time = new Date(Math.max(...quotes.map((quote) => quote.time ?? 0)) * 1000);
  const today = localDate(time) === localDate(now);
  return (singular: boolean, state: string) => `${today ? (singular ? "is" : "are") : singular ? "was" : "were"} ${state}${today ? "" : ` on ${day.format(time)}`}`;
}

const isUp = ({ changePercent = 0 }: Quote) => changePercent > 0;
const isDown = ({ changePercent = 0 }: Quote) => changePercent < 0;

/** The US by the S&P 500, with the sector that moved furthest the same way. */
function america(quotes: ReadonlyMap<string, Quote>, now: Date): string[] {
  const index = quotes.get("^GSPC");
  if (index?.changePercent === undefined || index.time === undefined) return [];
  const move = index.changePercent;
  const says = saying([index], now);
  if (Math.abs(move) < 0.005) return [`US shares ${says(false, "flat")}.`];
  const size = formatPercent(move).slice(1);
  const furthest = SECTORS.map(({ symbol, name }) => ({ name, move: quotes.get(symbol)?.changePercent ?? 0 })).reduce((most, each) => (each.move * Math.sign(move) > most.move * Math.sign(move) ? each : most));
  const led = furthest.move * move > 0 ? `, led by ${furthest.name} (${formatPercent(furthest.move)})` : "";
  return [`US shares ${says(false, `${move > 0 ? "up" : "down"} ${size}`)}${led}.`];
}

/** Another region by how many of its indices are up. */
function region(title: string, quotes: Quote[], now: Date): string[] {
  if (quotes.length === 0) return [];
  const says = saying(quotes, now);
  const up = quotes.filter(isUp).length;
  const state = up === quotes.length ? "up" : quotes.every(isDown) ? "down" : "mixed";
  return [`${title} ${says(true, state)}${state === "mixed" ? `, with ${up} of ${quotes.length} indices up` : ""}.`];
}

/** "US shares are down 0.42%, led by Technology (-1.60%). Europe is up. Asia-Pacific is mixed, with 4 of 6 indices up." Empty before there are prices. */
export function marketsInShort(quotes: ReadonlyMap<string, Quote>, now: Date): string {
  const [, ...others] = WORLD_INDICES;
  const priced = (symbols: string[]) => symbols.flatMap((symbol) => quotes.get(symbol) ?? []).filter(({ changePercent, time }) => changePercent !== undefined && time !== undefined);
  return [...america(quotes, now), ...others.flatMap(({ title, items }) => region(title, priced(items.map(({ symbol }) => symbol)), now))].join(" ");
}
