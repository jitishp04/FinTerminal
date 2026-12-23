// Three rehype plugins for a brief's text, which work on it once it's HTML: its symbols as links to their stock's page,
// its dates as the app writes them, and its table's headings on each cell. Pure.
import { tickerCommand } from "./commands";
import { formatDay } from "./format";
import { pathOf } from "./pages";

interface HtmlNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, string>;
  children?: HtmlNode[];
}

/** Where a symbol is only part of something else: a source's link, or code. */
const LEFT_ALONE = ["a", "code", "pre"];

const escape = (symbol: string) => symbol.replace(/[.^$=-]/g, "\\$&");

const linkTo = (symbol: string): HtmlNode => ({ type: "element", tagName: "a", properties: { href: pathOf(tickerCommand(symbol)) }, children: [{ type: "text", value: symbol }] });

const textOf = (node: HtmlNode): string => node.value ?? node.children?.map(textOf).join("") ?? "";
const within = (node: HtmlNode, tag: string): HtmlNode[] => (node.children ?? []).flatMap((child) => (child.tagName === tag ? [child] : within(child, tag)));

/** Gives each cell after a row's first its column's heading as `data-label`, for where the table is too narrow for columns. */
export function labelCells() {
  return (root: HtmlNode) => {
    for (const table of within(root, "table")) {
      const headings = within(table, "th").map(textOf);
      for (const row of within(table, "tr")) {
        within(row, "td").forEach((cell, i) => {
          if (i > 0) cell.properties = { ...cell.properties, "data-label": headings[i] };
        });
      }
    }
  };
}

/** Writes "2026-12-12" as "12 Dec 2026", but not in code or in a source's link. */
export function readDates() {
  return function walk(node: HtmlNode) {
    for (const child of node.children ?? []) {
      if (child.type === "text") child.value = child.value?.replace(/\b\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g, formatDay);
      else if (!LEFT_ALONE.includes(child.tagName ?? "")) walk(child);
    }
  };
}

/** Links each of `symbols` where it stands as a word of its own. One of a single letter, such as T, only where it's all there is. */
export function linkSymbols(symbols: string[]) {
  const long = symbols.filter((symbol) => symbol.length > 1).toSorted((a, b) => b.length - a.length);
  const word = long.length > 0 && new RegExp(`(?<![\\w.^&-])(${long.map(escape).join("|")})(?![\\w&-]|\\.\\w)`);

  function split(text: HtmlNode): HtmlNode[] {
    const value = text.value ?? "";
    if (symbols.includes(value.trim())) return [linkTo(value.trim())];
    // With the symbols in brackets, split() keeps them: every other part is one.
    return word ? value.split(word).flatMap((part, i) => (i % 2 === 1 ? [linkTo(part)] : part ? [{ type: "text", value: part }] : [])) : [text];
  }
  function walk(node: HtmlNode) {
    node.children = node.children?.flatMap((child) => {
      if (child.type === "text") return split(child);
      if (!LEFT_ALONE.includes(child.tagName ?? "")) walk(child);
      return [child];
    });
  }
  return () => walk;
}
