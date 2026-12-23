/** What a name says about the kind of company it is, at its start or its end. */
const START = /^(?:the|ab|aktiebolaget|telefonaktiebolaget lm)\s+/i;
const END = /(?:,?\s+(?:inc|incorporated|corp|corporation|company|co|public limited company|limited|ltd|plc|n\.?v|s\.?a|s\.?p\.?a|se|ag|ab|asa|a\/s|oyj|pbc|l\.?p)\.?|\s*\((?:the|publ)\)|\s+&(?=$|,))$/i;

/** Those people know by something else than what's left. */
const KNOWN: Record<string, string> = { "H & M Hennes & Mauritz": "H&M", "International Business Machines": "IBM" };

/** A company's name as people say it: "Coca-Cola" for "The Coca-Cola Company", and "Ericsson" for "Telefonaktiebolaget LM Ericsson (publ)". Of a name that's nothing else, nothing goes. */
export function shortName(name: string): string {
  let short = name.trim();
  for (let next = short.replace(END, ""); next && next !== short; next = short.replace(END, "")) short = next;
  short = short.replace(START, "").replace(/\bETF Trust$/, "ETF");
  return KNOWN[short] ?? (short || name);
}
