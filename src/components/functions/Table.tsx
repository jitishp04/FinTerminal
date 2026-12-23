import { Fragment, type ReactNode, useState } from "react";
import { nextSort, type Sort, sortBy, type SortValue } from "@/lib/sort";

export interface Column<Row> {
  id: string;
  title: string;
  /** Only read out, as over a row's buttons. */
  untitled?: boolean;
  /** What it means, where the title can't say. */
  about?: string;
  /** What the table sorts by when you click the title. Without one, it can't be. */
  value?: (row: Row) => SortValue;
  cell: (row: Row) => ReactNode;
  /** The widths it shows at, as "hidden @2xl:table-cell". */
  show?: string;
  left?: boolean;
  className?: string;
}

/** Takes the width that's left, so that a long name is what gives way. In a wide table every column gets some, which keeps the figures near the name. */
export const NAME = "w-full max-w-0 @3xl:w-[30%]";

const TABLE =
  "w-full self-start text-right whitespace-nowrap [&_td]:px-1.5 [&_td]:py-(--row) [&_td:first-child]:pl-(--edge) [&_td:last-child]:pr-(--edge) [&_th]:px-1.5 [&_th]:py-(--row) [&_th]:font-normal [&_th:first-child]:pl-(--edge) [&_th:last-child]:pr-(--edge) @4xl:[&_td]:px-2.5 @4xl:[&_th]:px-2.5";

interface TableProps<Row> {
  label: string;
  /** Its first column's title is the table's own, as where a page has one for each region. */
  titled?: boolean;
  columns: Column<Row>[];
  rows: Row[];
  id: (row: Row) => string;
  /** The order it starts in: without one, the rows' own. */
  start?: Sort;
  /** Rows that stay under the others, whatever those are sorted by. */
  last?: Row[];
  /** What a click on a row does. Its name is a link to the same. */
  open?: (row: Row) => (() => void) | undefined;
  /** More about a row, in a line of its own under it. */
  under?: (row: Row) => ReactNode;
  /** The row pointed at, here or in a chart beside it. */
  active?: string;
  onActive?: (id: string | undefined) => void;
}

/** A table that sorts by any column whose title you click, and once more to turn it round. */
export function Table<Row>({ label, titled, columns, rows, id, start, last = [], open, under, active, onActive }: TableProps<Row>) {
  const [chosen, setChosen] = useState<Sort>();
  // The column chosen may have made way for others.
  const sort = columns.some(({ id: each }) => each === chosen?.by) ? chosen : start;
  const by = columns.find((column) => column.id === sort?.by)?.value;
  const sorted = sort && by ? sortBy(rows, by, sort.descending) : rows;
  const place = ({ show = "", left, className = "" }: Column<Row>) => `${show} ${left ? "text-left" : ""} ${className}`;

  return (
    <table aria-label={label} className={`${TABLE} ${titled ? "[&_th:first-child]:font-semibold [&_th:first-child]:text-foreground" : ""}`}>
      <thead className="sticky top-0 z-1 bg-background text-muted shadow-[inset_0_-1px_var(--border)]">
        <tr>
          {columns.map((column) => {
            const { id: each, title, untitled, about, value, left } = column;
            const on = sort?.by === each ? sort : undefined;
            return (
              <th key={each} scope="col" title={about} aria-sort={on && (on.descending ? "descending" : "ascending")} className={place(column)}>
                {value ? (
                  <button
                    type="button"
                    onClick={() => setChosen(nextSort(sort, each, rows.some((row) => typeof value(row) === "string")))}
                    className={`relative hover:text-foreground focus-visible:outline focus-visible:outline-accent ${on ? "text-foreground" : ""}`}
                  >
                    {title}
                    {/* Beside the title and out of its way, so that no column changes width. */}
                    {on && (
                      <span aria-hidden className={`absolute top-1/2 -translate-y-1/2 text-[0.5rem] ${left ? "left-full pl-0.5" : "right-full pr-0.5"}`}>
                        {on.descending ? "▼" : "▲"}
                      </span>
                    )}
                  </button>
                ) : (
                  <span className={untitled ? "sr-only" : ""}>{title}</span>
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {[...sorted, ...last].map((row) => {
          const onClick = open?.(row);
          const more = under?.(row);
          const point = onActive && { onPointerEnter: () => onActive(id(row)), onPointerLeave: () => onActive(undefined), onFocus: () => onActive(id(row)), onBlur: () => onActive(undefined) };
          return (
            <Fragment key={id(row)}>
              <tr onClick={onClick} {...point} className={`${more ? "" : "border-b border-line"} ${onClick ? "cursor-pointer" : ""} ${active === id(row) ? "bg-hover" : ""} hover:bg-hover`}>
                {columns.map((column) => (
                  <td key={column.id} className={place(column)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
              {more && (
                <tr className="border-b border-line">
                  <td colSpan={columns.length} className="text-left whitespace-normal">
                    {more}
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
