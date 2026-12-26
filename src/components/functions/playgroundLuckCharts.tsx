import type { ReactNode } from "react";
import { histogram } from "@/lib/dcf";
import { formatInteger } from "@/lib/format";
import { START_MONEY } from "@/lib/playground";
import { formatYearly, type Histories, type Luck, shareOf, type Spread } from "@/lib/playgroundLuck";
import { useSize } from "./useSize";

const FONT = 12;
/** No digit is wider, and few letters are, so text can be measured without the page. */
const DIGIT = 7;
/** Under a chart, for its axis. */
const FOOT = 24;
/** Above the bars, for the line's label. */
const HEAD = 26;
const BINS = 44;

/** A chart as wide and as high as its box, so that its text keeps its size. */
function Sized({ children }: { children: (width: number, height: number) => ReactNode }) {
  const [ref, { width, height }] = useSize();
  return (
    <div ref={ref} className="absolute inset-0">
      {width > 0 && height > 0 && children(width, height)}
    </div>
  );
}

/** The smallest of 1, 2, 5, 10, 20 and so on (or 0.5, 0.2, 0.1) that parts `span` into at most `most`. */
function stepFor(span: number, most: number): number {
  const power = 10 ** Math.floor(Math.log10(span / most));
  return [1, 2, 5, 10].map((digit) => digit * power).find((step) => span / step <= most) ?? 10 * power;
}

/** The multiples of `step` from `from` to `to`. */
const multiples = (step: number, from: number, to: number) => {
  const first = Math.ceil(from / step);
  return Array.from({ length: Math.max(0, Math.floor(to / step) - first + 1) }, (_, i) => (first + i) * step);
};

/** What the shuffles made a year, as bars, those it beat stronger, with what it really made as a line. */
export function ShuffleChart({ luck: { real, returns, beat } }: { luck: Luck }) {
  const [lowest, highest] = [returns[0], returns[returns.length - 1]];
  const [from, to] = [Math.min(lowest, real), Math.max(highest, real)];
  if (formatYearly(from) === formatYearly(to)) return <p className="text-xs text-muted">Every shuffle made {formatYearly(real)} a year, as the real order did.</p>;

  // The line is where one bar ends and the next begins, so every bar is wholly beaten or not.
  const size = (to - from) / BINS;
  const below = Math.ceil((real - from) / size);
  const above = Math.ceil((to - real) / size);
  const start = real - below * size;
  const bars = [
    ...(below > 0 ? histogram(returns.slice(0, beat), start, real, below) : []),
    // A tie can be a hair under it, and isn't beaten.
    ...(above > 0 ? histogram(returns.slice(beat).map((each) => Math.max(each, real)), real, real + above * size, above) : []),
  ];
  const tallest = Math.max(...bars);
  const label = `The real order: ${formatYearly(real)}`;

  return (
    <Sized>
      {(width, height) => {
        const x = (value: number) => (width * (value - start)) / (bars.length * size);
        const floor = height - FOOT;
        const step = stepFor(100 * bars.length * size, width / 90);
        const decimals = Math.max(0, -Math.floor(Math.log10(step)));
        const line = Math.min(Math.max(x(real), 1), width - 1);
        const labelFits = line + 8 + label.length * DIGIT < width;
        return (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`What it made a year in ${formatInteger(returns.length)} shuffles, from ${formatYearly(lowest)} to ${formatYearly(highest)}. In the real order it made ${formatYearly(real)}, more than in ${shareOf(beat, returns.length)}.`}
            className="block"
          >
            {bars.map((count, i) => {
              const tall = ((floor - HEAD) * count) / tallest;
              return <rect key={i} x={x(start + i * size) + 0.5} y={floor - tall} width={width / bars.length - 1} height={tall} fill="var(--muted)" opacity={i < below ? 0.75 : 0.32} />;
            })}
            <line x1={0} x2={width} y1={floor + 0.5} y2={floor + 0.5} stroke="var(--border)" />
            {multiples(step, 100 * start, 100 * (start + bars.length * size)).map((tick) => {
              const at = x(tick / 100);
              const text = `${tick.toFixed(decimals)}%`;
              const half = (text.length * DIGIT) / 2;
              return at < half || at > width - half ? null : (
                <text key={tick} x={at} y={height - 6} textAnchor="middle" fontSize={FONT} fill="var(--muted)">
                  {text}
                </text>
              );
            })}
            <line x1={line} x2={line} y1={2} y2={floor} stroke="var(--foreground)" strokeWidth={2} />
            <text x={labelFits ? line + 8 : line - 8} y={HEAD / 2} textAnchor={labelFits ? "start" : "end"} fontSize={FONT} fill="var(--foreground)">
              {label}
            </text>
          </svg>
        );
      }}
    </Sized>
  );
}

/** 1, 2 and 5 times each power of ten from `low` to `high`, or only the powers where those are too many. None under 1, which would read as 0. */
function moneyTicks(low: number, high: number, most: number): number[] {
  const powers = multiples(1, Math.floor(Math.log10(low)), Math.ceil(Math.log10(high))).map((power) => 10 ** power);
  const within = (ticks: number[]) => ticks.filter((tick) => tick >= Math.max(1, low) && tick <= high);
  const all = within(powers.flatMap((power) => [power, 2 * power, 5 * power]));
  return all.length <= most ? all : within(powers);
}

/** What the money became over the years: the middle of the histories, half of them around it, and 9 in 10. Equal steps up are equal gains in percent. */
export function FanChart({ histories: { fan, runs } }: { histories: Histories }) {
  const end = fan[fan.length - 1];
  // Never so narrow that a flat line fills the chart with nothing.
  const low = START_MONEY * Math.min(0.8, ...fan.map((each) => each.low));
  const high = START_MONEY * Math.max(1.25, ...fan.map((each) => each.high));
  const sum = (money: number) => formatInteger(START_MONEY * money);
  const inYears = (years: number) => `${years} ${years === 1 ? "year" : "years"}`;

  return (
    <Sized>
      {(width, height) => {
        const floor = height - FOOT;
        const ticks = moneyTicks(low, high, floor / 30);
        const right = width - Math.max(...ticks.map((tick) => formatInteger(tick).length)) * DIGIT - 8;
        const x = (years: number) => (right * years) / end.years;
        const y = (money: number) => 8 + ((floor - 8) * Math.log(high / money)) / Math.log(high / low);
        const along = (key: keyof Spread) => fan.map((each) => `${x(each.years).toFixed(1)},${y(START_MONEY * each[key]).toFixed(1)}`);
        const band = (under: keyof Spread, over: keyof Spread) => [...along(under), ...along(over).reverse()].join(" ");
        const step = Math.max(1, stepFor(end.years, right / 75));
        return (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`What ${sum(1)} became over ${inYears(Math.round(end.years))} in ${formatInteger(runs)} made-up histories: ${sum(end.middle)} in the middle one, and ${sum(end.low)} to ${sum(end.high)} in 9 of 10.`}
            className="block"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={0} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
                <text x={right + 8} y={y(tick)} dominantBaseline="central" fontSize={FONT} fill="var(--muted)">
                  {formatInteger(tick)}
                </text>
              </g>
            ))}
            <polygon points={band("low", "high")} fill="var(--muted)" opacity={0.2} />
            <polygon points={band("lower", "upper")} fill="var(--muted)" opacity={0.3} />
            <polyline points={along("middle").join(" ")} fill="none" stroke="var(--foreground)" strokeWidth={2} strokeLinejoin="round" />
            {/* A stock's last year is often a day or two short. */}
            {multiples(step, step, 1.02 * end.years).map((years) => (
              <text key={years} x={x(years)} y={height - 6} textAnchor="middle" fontSize={FONT} fill="var(--muted)">
                {inYears(years)}
              </text>
            ))}
          </svg>
        );
      }}
    </Sized>
  );
}
