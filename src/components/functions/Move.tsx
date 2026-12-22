import { formatChange } from "@/lib/format";

export const toneOf = (amount: number) => (amount > 0 ? "text-up" : amount < 0 ? "text-down" : "text-muted");

/** A move in money, in whole numbers: "▲ +1,234". */
export function Move({ amount }: { amount: number }) {
  const rounded = Math.round(amount);
  return (
    <span className={toneOf(rounded)}>
      {rounded > 0 ? "▲ " : rounded < 0 ? "▼ " : ""}
      {formatChange(rounded, 0)}
    </span>
  );
}
