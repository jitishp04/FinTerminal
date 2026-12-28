import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { stocksFor } from "@/lib/playgroundSetup";
import { shortName } from "@/lib/shortName";
import { companyQuery } from "@/lib/suggest";
import type { Company } from "@/lib/types";
import { lookUp, MINE } from "../Search";
import { FIELD } from "./portfolioLook";

interface StockFieldProps {
  label?: string;
  /** The stock in use. Without one, it's for adding. */
  stock?: Company;
  /** Those of yours it needn't offer. */
  without?: string[];
  onPick: (stock: Company) => void;
}

/** A stock to choose. Focused, it offers yours, and any other by name or symbol. */
export function StockField({ label = "Stock", stock, without = [], onPick }: StockFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  /** Undefined while nobody is choosing. */
  const [text, setText] = useState<string>();
  const [active, setActive] = useState(0);
  const choosing = text !== undefined;
  const query = companyQuery(text ?? "");
  const mine = useQuery({ ...MINE, enabled: choosing });
  const found = useQuery({ ...lookUp(query), enabled: choosing && query !== "", placeholderData: keepPreviousData });
  const offered = choosing ? stocksFor(text, { mine: mine.data, found: found.data }) : [];
  // One typed is offered all the same, or it would look as if there were none.
  const options = text?.trim() ? offered : offered.filter(({ symbol }) => !without.includes(symbol));
  const at = Math.min(active, options.length - 1);

  function pick(company: Company | undefined) {
    if (!company) return;
    onPick({ symbol: company.symbol, ...(company.name && { name: company.name }) });
    input.current!.blur();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (at + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      setActive(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(options[at]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      input.current!.blur();
    }
  }

  return (
    <div className="relative flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={options.length > 0 ? `${id}-${at}` : undefined}
        value={text ?? (stock ? called(stock) : "")}
        placeholder="A name or a symbol"
        autoComplete="off"
        spellCheck={false}
        onFocus={() => {
          setText("");
          setActive(0);
        }}
        onBlur={() => setText(undefined)}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        className={`w-full py-1 ${FIELD}`}
      />
      {choosing && (options.length > 0 || text.trim() !== "") && (
        <ul id={`${id}-list`} role="listbox" aria-label="Stocks" className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-sm border border-border bg-panel py-1 shadow-lg shadow-black/25">
          {options.map((company, i) => (
            <li
              key={company.symbol}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              // Keeps the focus in the field until it's picked.
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => setActive(i)}
              onClick={() => pick(company)}
              className={`flex cursor-pointer items-baseline justify-between gap-3 px-2 py-1 ${i === at ? "bg-selected text-on-selected" : ""}`}
            >
              <span className="truncate">{company.name ? shortName(company.name) : company.symbol}</span>
              {company.name && <span className="shrink-0 text-xs text-muted">{company.symbol}</span>}
            </li>
          ))}
          {options.length === 0 && (
            <li role="presentation" className="px-2 py-1 text-muted">
              {found.isFetching ? "Looking for companies…" : found.error ? found.error.message : "Nothing by that name"}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

const called = ({ symbol, name }: Company) => (name ? `${shortName(name)}  ${symbol}` : symbol);
