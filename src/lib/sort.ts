// Sorting a table by one of its columns. Pure.

/** What a row has in a column. Undefined is nothing, and goes last. */
export type SortValue = string | number | undefined;

export interface Sort {
  /** The column's id. */
  by: string;
  descending: boolean;
}

/** A first click on a column sorts biggest first, or A to Z for words. Another on the same one turns it round. */
export const nextSort = (current: Sort | undefined, by: string, words: boolean): Sort => ({ by, descending: current?.by === by ? !current.descending : !words });

/** The rows by `value`, those without one last either way, and ties in the order they came. */
export function sortBy<Row>(rows: Row[], value: (row: Row) => SortValue, descending: boolean): Row[] {
  return rows.toSorted((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
    const order = typeof x === "string" ? x.localeCompare(String(y), "en") : x - Number(y);
    return descending ? -order : order;
  });
}
