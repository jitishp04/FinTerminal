import { formatChange } from "@/lib/format";

export const toneOf = (amount: number) => (amount > 0 ? "text-up" : amount < 0 ? "text-down" : "text-muted");

/** A move in money, in whole numbers: "+1,234". */
export function Move({ amount }: { amount: number }) {
  const rounded = Math.round(amount);
  return <span className={toneOf(rounded)}>{formatChange(rounded, 0)}</span>;
}

interface MoveBarProps {
  move: number;
  /** The furthest down and up among the moves beside it, from 0 or below to 0 or above: they fill the width. */
  range: [number, number];
  className: string;
}

/** A move as a bar from a line at 0: up to the right, down to the left. */
export function MoveBar({ move, range: [low, high], className }: MoveBarProps) {
  const at = (value: number) => (high > low ? (100 * (value - low)) / (high - low) : 0);
  return (
    <span aria-hidden className={`relative block h-2 ${className}`}>
      <span className="absolute -inset-y-1 w-px bg-border" style={{ left: `${at(0)}%` }} />
      {move !== 0 && <span className={`absolute inset-y-0 rounded-[1px] ${move > 0 ? "bg-up" : "bg-down"}`} style={{ left: `${at(Math.min(0, move))}%`, width: `${at(Math.abs(move)) - at(0)}%` }} />}
    </span>
  );
}
