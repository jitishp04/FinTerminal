import { describe, expect, it } from "vitest";
import { isUsMarketOpen, nextUsMarketChange } from "./market";

const at = (iso: string) => isUsMarketOpen(new Date(iso));

describe("isUsMarketOpen", () => {
  // Mon 26 Oct 2026, New York on daylight time (UTC-4)
  it("is open 9:30–16:00 New York time on weekdays", () => {
    expect(at("2026-10-26T13:29:00Z")).toBe(false); // 09:29
    expect(at("2026-10-26T13:30:00Z")).toBe(true); // 09:30
    expect(at("2026-10-26T19:59:00Z")).toBe(true); // 15:59
    expect(at("2026-10-26T20:00:00Z")).toBe(false); // 16:00
  });

  it("is closed on weekends", () => {
    expect(at("2026-10-24T15:00:00Z")).toBe(false); // Sat 11:00
    expect(at("2026-10-25T15:00:00Z")).toBe(false); // Sun 11:00
  });

  // Mon 2 Nov 2026, after daylight time ends: New York is UTC-5
  it("follows New York's daylight-saving change", () => {
    expect(at("2026-11-02T14:00:00Z")).toBe(false); // 09:00
    expect(at("2026-11-02T14:30:00Z")).toBe(true); // 09:30
  });

  // The New York Stock Exchange's own list for each year. 17:00 UTC is noon or 13:00 there.
  it.each([
    [2025, ["01-01", "01-20", "02-17", "04-18", "05-26", "06-19", "07-04", "09-01", "11-27", "12-25"]],
    [2026, ["01-01", "01-19", "02-16", "04-03", "05-25", "06-19", "07-03", "09-07", "11-26", "12-25"]],
    [2027, ["01-01", "01-18", "02-15", "03-26", "05-31", "06-18", "07-05", "09-06", "11-25", "12-24"]],
    [2028, ["01-17", "02-21", "04-14", "05-29", "06-19", "07-04", "09-04", "11-23", "12-25"]],
  ])("is closed on %i's holidays, and open on every other weekday", (year, holidays) => {
    const closed = [];
    for (let day = new Date(`${year}-01-01T16:00:00Z`); day.getUTCFullYear() === year; day = new Date(day.getTime() + 86_400_000)) {
      if (day.getUTCDay() % 6 !== 0 && !isUsMarketOpen(day)) closed.push(day.toISOString().slice(5, 10));
    }
    expect(closed).toEqual(holidays);
  });

  it.each(["2026-11-27", "2026-12-24", "2025-07-03"])("closes at 13:00 on %s", (day) => {
    const zone = day.includes("-07-") ? "-04:00" : "-05:00";
    expect(at(`${day}T12:59:00${zone}`)).toBe(true);
    expect(at(`${day}T13:00:00${zone}`)).toBe(false);
  });
});

describe("nextUsMarketChange", () => {
  const next = (iso: string) => nextUsMarketChange(new Date(iso)).toISOString().slice(0, 16);

  it("is the close while it's open", () => {
    expect(next("2026-10-26T13:30:00Z")).toBe("2026-10-26T20:00"); // Mon 09:30
    expect(next("2026-12-24T15:00:00Z")).toBe("2026-12-24T18:00"); // closes early
  });

  it("is the next opening otherwise, past a weekend and a holiday", () => {
    expect(next("2026-10-26T13:29:59Z")).toBe("2026-10-26T13:30"); // Mon 09:29
    expect(next("2026-10-30T20:00:00Z")).toBe("2026-11-02T14:30"); // Fri close, and the clocks change that weekend
    expect(next("2026-12-24T18:00:00Z")).toBe("2026-12-28T14:30"); // over Christmas
  });
});
