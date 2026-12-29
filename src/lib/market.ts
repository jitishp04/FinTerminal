// When the US market is open. Every time here is New York's.
const NEW_YORK = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const OPENS = 9 * 60 + 30;
const CLOSES = 16 * 60;
const CLOSES_EARLY = 13 * 60;
const HALF_HOUR = 30 * 60_000;

/**
 * US stocks' regular session: 09:30 to 16:00, or 13:00 on the eves of some holidays, on days the New York Stock Exchange
 * trades. A closing it calls for once, as on a day of mourning, isn't known here.
 */
export function isUsMarketOpen(date: Date): boolean {
  const parts = Object.fromEntries(NEW_YORK.formatToParts(date).map((p) => [p.type, p.value]));
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  if (parts.weekday === "Sat" || parts.weekday === "Sun" || minutes < OPENS || minutes >= CLOSES) return false;
  const { holidays, early } = daysOff(Number(parts.year));
  const day = `${parts.month}-${parts.day}`;
  return !holidays.includes(day) && (minutes < CLOSES_EARLY || !early.includes(day));
}

/** When the US market next opens, or closes if it's open. */
export function nextUsMarketChange(date: Date): Date {
  const open = isUsMarketOpen(date);
  // It opens and closes on a half hour, in every time zone.
  let time = Math.floor(date.getTime() / HALF_HOUR) * HALF_HOUR;
  do time += HALF_HOUR;
  while (isUsMarketOpen(new Date(time)) === open);
  return new Date(time);
}

const closesAfter = new Map<string, Date>();

/** When the US market closes next after its own close on a day: for "2026-12-24", on the 28th. */
export function usCloseAfter(day: string): Date {
  let close = closesAfter.get(day);
  if (!close) {
    // By 23:00 UTC it has closed, and it's still that day in New York.
    close = nextUsMarketChange(nextUsMarketChange(new Date(`${day}T23:00:00Z`)));
    closesAfter.set(day, close);
  }
  return close;
}

/** The year's weekday holidays, and the days that close early, as "12-25". */
function daysOff(year: number): { holidays: string[]; early: string[] } {
  // Noon UTC is the same day in New York.
  const at = (month: number, day: number) => new Date(Date.UTC(year, month - 1, day, 12));
  const name = (date: Date) => date.toISOString().slice(5, 10);
  /** The nth such weekday of a month: 1 is Monday. */
  const nth = (month: number, weekday: number, n: number) => at(month, 1 + ((weekday - at(month, 1).getUTCDay() + 7) % 7) + 7 * (n - 1));
  /** A date's day off: the Friday before a Saturday, the Monday after a Sunday. */
  const observed = (month: number, day: number) => at(month, day + ({ 6: -1, 0: 1 }[at(month, day).getUTCDay()] ?? 0));

  const easter = easterSunday(year);
  const thanksgiving = nth(11, 4, 4);
  const holidays = [
    // On a Saturday, New Year's Day has no day off: the Friday closes the old year.
    ...(at(1, 1).getUTCDay() === 6 ? [] : [observed(1, 1)]),
    nth(1, 1, 3), // Martin Luther King Jr. Day
    nth(2, 1, 3), // Presidents' Day
    at(easter.month, easter.day - 2), // Good Friday
    at(5, 31 - ((at(5, 31).getUTCDay() + 6) % 7)), // Memorial Day, May's last Monday
    observed(6, 19), // Juneteenth
    observed(7, 4), // Independence Day
    nth(9, 1, 1), // Labor Day
    thanksgiving,
    observed(12, 25), // Christmas
  ].map(name);
  const early = [at(7, 3), at(11, thanksgiving.getUTCDate() + 1), at(12, 24)].map(name);
  return { holidays, early };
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
