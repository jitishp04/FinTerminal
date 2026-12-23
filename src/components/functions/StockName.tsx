import { type Command, tickerCommand } from "@/lib/commands";
import { shortName } from "@/lib/shortName";
import { CommandLink } from "../PageLink";
import { holdingLabel } from "./portfolioLook";

interface StockNameProps {
  symbol: string;
  /** Yahoo's name for it, or yours. */
  name?: string;
  /** Without it, the name isn't a link. */
  onOpen?: (command: Command) => void;
}

/** A stock's name and symbol, in a table's first column: a link, so that it can open in a new tab too. In a narrow panel the symbol goes under the name. */
export function StockName({ symbol, name = symbol, onOpen }: StockNameProps) {
  const className = "flex flex-col @lg:flex-row @lg:items-baseline @lg:gap-2";
  const parts = (
    <>
      <span className="truncate font-semibold">{shortName(name)}</span>
      {/* Some symbols are only a code, which says nothing beside the name. */}
      {name !== symbol && holdingLabel(symbol, name) === symbol && <span className="shrink-0 text-xs text-muted">{symbol}</span>}
    </>
  );
  const title = name === symbol ? symbol : `${symbol}: ${name}`;
  if (!onOpen) {
    return (
      <span title={title} className={className}>
        {parts}
      </span>
    );
  }
  return (
    <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} title={title} className={`${className} focus-visible:outline focus-visible:outline-accent`}>
      {parts}
    </CommandLink>
  );
}

interface ListedNameProps {
  symbol: string;
  name: string;
  /** Something short after it: what it's quoted in, or its ticker. */
  note?: string;
  onOpen: (command: Command) => void;
}

/** The name of something on one of our own lists, such as an index or a sector. */
export const ListedName = ({ symbol, name, note, onOpen }: ListedNameProps) => (
  <CommandLink command={tickerCommand(symbol)} onOpen={onOpen} title={symbol} className="block truncate font-semibold focus-visible:outline focus-visible:outline-accent">
    {name}
    {note && <span className="ml-2 text-xs font-normal text-muted">{note}</span>}
  </CommandLink>
);
