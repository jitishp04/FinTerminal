import { formatDay, formatFraction } from "./format";
import type { Trade, Trial } from "./playground";

const average = (trades: Trade[]) => trades.reduce((sum, { gain }) => sum + gain, 0) / trades.length;

const percent = (gain: number) => formatFraction(Math.abs(gain));

/** What the trades came to: how many were won, what they made and lost, the best and the worst. One it still owns is neither won nor lost. */
export function tradesInWords(trades: Trade[], days: Trial["days"]): string {
  if (trades.length === 0) return "With these settings it never bought, so there are no trades.";
  const finished = trades.filter(({ sold }) => sold !== undefined);
  const open = finished.length < trades.length;
  if (finished.length === 0) return `It bought once, on ${formatDay(days[trades[0].bought].date)}, and still owns it, so nothing is won or lost yet.`;

  const won = finished.filter(({ gain }) => gain > 0);
  const lost = finished.filter(({ gain }) => gain <= 0);
  const count = finished.length;
  const all = count === 1 ? `its only ${open ? "finished " : ""}trade` : `all ${count} ${open ? "finished " : ""}trades`;
  const sentences: string[] = [];
  if (lost.length === 0) {
    sentences.push(`It won ${all}, making ${percent(average(won))}${count > 1 ? " on average" : ""}.`);
  } else if (won.length === 0) {
    sentences.push(`It lost ${percent(average(lost))}${count > 1 ? " on average" : ""} on ${all}.`);
  } else {
    sentences.push(
      `It won ${won.length} of ${count} ${open ? "finished " : ""}trades, making ${percent(average(won))}${won.length > 1 ? " on average" : ""}, and lost ${percent(average(lost))}${lost.length > 1 ? " on average" : ""} on the other ${lost.length === 1 ? "one" : lost.length}.`,
    );
  }
  if (count > 1) {
    const byGain = finished.toSorted((a, b) => b.gain - a.gain);
    const told = ({ gain, sold }: Trade) => `${gain > 0 ? "made" : "lost"} ${percent(gain)}, sold on ${formatDay(days[sold!].date)}`;
    sentences.push(`The best ${told(byGain[0])}, and the worst ${told(byGain[count - 1])}.`);
  }
  if (open) sentences.push("It still owns the last one, which isn't counted.");
  return sentences.join(" ");
}
