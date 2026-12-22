/** How many symbols of a list are asked about at once, so Yahoo isn't asked about all of them in one go. */
export const AT_ONCE = 4;

/** `work` on each item, at most `limit` at a time, with the results in the items' order. */
export async function atMost<T, R>(limit: number, items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
