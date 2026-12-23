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

/** A move as a bar from the middle: up to the right, down to the left. `most` is the largest beside it, which fills its half. */
export const MoveBar = ({ move, most, className }: { move: number; most: number; className: string }) => (
  <span aria-hidden className={`relative block h-2.5 border-x border-transparent before:absolute before:-inset-y-1 before:left-1/2 before:w-px before:bg-border ${className}`}>
    {move !== 0 && <span className={`absolute inset-y-0 rounded-xs ${move > 0 ? "left-1/2 bg-up" : "right-1/2 bg-down"}`} style={{ width: `${(50 * Math.abs(move)) / most}%` }} />}
  </span>
);
