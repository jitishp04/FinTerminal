// When a market is open: New York's and Stockholm's.
interface DaysOff {
  /** Weekdays, as "12-25". */
  holidays: string[];
  /** The days it closes early. */
  early: string[];
}

/** A stock market's regular session, in minutes of its own day. A closing it calls for once, as on a day of mourning, isn't known here. */
export interface Market {
  clock: Intl.DateTimeFormat;
  opens: number;
  closes: number;
  closesEarly: number;
  daysOff: (year: number) => DaysOff;
}

const clockIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const HALF_HOUR = 30 * 60_000;

/** The New York Stock Exchange's days, which all US stocks trade on. */
export const NEW_YORK: Market = { clock: clockIn("America/New_York"), opens: 9 * 60 + 30, closes: 16 * 60, closesEarly: 13 * 60, daysOff: newYorkDaysOff };
export const STOCKHOLM: Market = { clock: clockIn("Europe/Stockholm"), opens: 9 * 60, closes: 17 * 60 + 30, closesEarly: 13 * 60, daysOff: stockholmDaysOff };

export function isMarketOpen({ clock, opens, closes, closesEarly, daysOff }: Market, date: Date): boolean {
  const parts = Object.fromEntries(clock.formatToParts(date).map((p) => [p.type, p.value]));
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  if (parts.weekday === "Sat" || parts.weekday === "Sun" || minutes < opens || minutes >= closes) return false;
  const { holidays, early } = daysOff(Number(parts.year));
  const day = `${parts.month}-${parts.day}`;
  return !holidays.includes(day) && (minutes < closesEarly || !early.includes(day));
}

/** When a market next opens, or closes if it's open. */
export function nextMarketChange(market: Market, date: Date): Date {
  const open = isMarketOpen(market, date);
  // Both open and close on a half hour, in every time zone.
  let time = Math.floor(date.getTime() / HALF_HOUR) * HALF_HOUR;
  do time += HALF_HOUR;
  while (isMarketOpen(market, new Date(time)) === open);
  return new Date(time);
}

export const isUsMarketOpen = (date: Date) => isMarketOpen(NEW_YORK, date);
export const nextUsMarketChange = (date: Date) => nextMarketChange(NEW_YORK, date);

const closesAfter = new Map<Market, Map<string, Date>>([
  [NEW_YORK, new Map()],
  [STOCKHOLM, new Map()],
]);

/** When a market closes next after its own close on a day: in New York for "2026-12-24", on the 28th. */
export function closeAfter(market: Market, day: string): Date {
  const known = closesAfter.get(market)!;
  let close = known.get(day);
  if (!close) {
    // By 23:00 UTC both have closed, and neither has opened again.
    close = nextMarketChange(market, nextMarketChange(market, new Date(`${day}T23:00:00Z`)));
    known.set(day, close);
  }
  return close;
}

/** Noon UTC is the same day in both. A day past a month's end is in the next. */
const at = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day, 12));
const name = (date: Date) => date.toISOString().slice(5, 10);
/** The first such weekday from a date on: 1 is Monday. */
const from = (year: number, month: number, day: number, weekday: number) => at(year, month, day + ((weekday - at(year, month, day).getUTCDay() + 7) % 7));

function newYorkDaysOff(year: number): DaysOff {
  const nth = (month: number, weekday: number, n: number) => from(year, month, 1 + 7 * (n - 1), weekday);
  /** A date's day off: the Friday before a Saturday, the Monday after a Sunday. */
  const observed = (month: number, day: number) => at(year, month, day + ({ 6: -1, 0: 1 }[at(year, month, day).getUTCDay()] ?? 0));

  const easter = easterSunday(year);
  const thanksgiving = nth(11, 4, 4);
  const holidays = [
    // On a Saturday, New Year's Day has no day off: the Friday closes the old year.
    ...(at(year, 1, 1).getUTCDay() === 6 ? [] : [observed(1, 1)]),
    nth(1, 1, 3), // Martin Luther King Jr. Day
    nth(2, 1, 3), // Presidents' Day
    at(year, easter.month, easter.day - 2), // Good Friday
    from(year, 5, 25, 1), // Memorial Day, May's last Monday
    observed(6, 19), // Juneteenth
    observed(7, 4), // Independence Day
    nth(9, 1, 1), // Labor Day
    thanksgiving,
    observed(12, 25), // Christmas
  ].map(name);
  const early = [at(year, 7, 3), at(year, 11, thanksgiving.getUTCDate() + 1), at(year, 12, 24)].map(name);
  return { holidays, early };
}

/** From Nasdaq's trading hours for its Nordic markets. A day off that falls on a weekend isn't moved. */
function stockholmDaysOff(year: number): DaysOff {
  const easter = easterSunday(year);
  const afterEaster = (days: number) => name(at(year, easter.month, easter.day + days));
  return {
    holidays: [
      "01-01",
      "01-06", // Epiphany
      afterEaster(-2), // Good Friday
      afterEaster(1),
      "05-01",
      afterEaster(39), // Ascension Day
      "06-06", // National Day
      name(from(year, 6, 19, 5)), // Midsummer Eve
      "12-24",
      "12-25",
      "12-26",
      "12-31",
    ],
    // The days before Epiphany, Good Friday, 1 May, Ascension Day and All Saints' Day.
    early: ["01-05", afterEaster(-3), "04-30", afterEaster(38), name(from(year, 10, 30, 5))],
  };
}

/** Easter Sunday in the Gregorian calendar, by Meeus, Jones and Butcher's method. */
function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return { month: Math.floor(n / 31), day: (n % 31) + 1 };
}
