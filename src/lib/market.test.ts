import { describe, expect, it } from "vitest";
import { closeAfter, isMarketOpen, isUsMarketOpen, NEW_YORK, nextUsMarketChange, STOCKHOLM } from "./market";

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

describe("Stockholm", () => {
  const open = (iso: string) => isMarketOpen(STOCKHOLM, new Date(iso));

  it("is open 9:00–17:30 on weekdays, by its own clock", () => {
    expect(["06:59", "07:00", "15:29", "15:30"].map((time) => open(`2026-10-22T${time}:00Z`))).toEqual([false, true, true, false]);
    expect(["07:59", "08:00", "16:29", "16:30"].map((time) => open(`2026-10-29T${time}:00Z`))).toEqual([false, true, true, false]);
  });

  // The weekdays from 2023 to 2026 on which its index has no close, and Nasdaq's own list for 2027.
  it.each([
    [2023, ["01-06", "04-07", "04-10", "05-01", "05-18", "06-06", "06-23", "12-25", "12-26"]],
    [2024, ["01-01", "03-29", "04-01", "05-01", "05-09", "06-06", "06-21", "12-24", "12-25", "12-26", "12-31"]],
    [2025, ["01-01", "01-06", "04-18", "04-21", "05-01", "05-29", "06-06", "06-20", "12-24", "12-25", "12-26", "12-31"]],
    [2026, ["01-01", "01-06", "04-03", "04-06", "05-01", "05-14", "06-19", "12-24", "12-25", "12-31"]],
    [2027, ["01-01", "01-06", "03-26", "03-29", "05-06", "06-25", "12-24", "12-31"]],
  ])("is closed on %i's holidays, and open on every other weekday", (year, holidays) => {
    const closed = [];
    for (let day = new Date(`${year}-01-01T10:00:00Z`); day.getUTCFullYear() === year; day = new Date(day.getTime() + 86_400_000)) {
      if (day.getUTCDay() % 6 !== 0 && !isMarketOpen(STOCKHOLM, day)) closed.push(day.toISOString().slice(5, 10));
    }
    expect(closed).toEqual(holidays);
  });

  it("closes at 13:00 on 2027's half days, and no others", () => {
    const early = [];
    for (let day = new Date("2027-01-01T14:00:00Z"); day.getUTCFullYear() === 2027; day = new Date(day.getTime() + 86_400_000)) {
      if (!isMarketOpen(STOCKHOLM, day) && isMarketOpen(STOCKHOLM, new Date(day.getTime() - 4 * 3_600_000))) early.push(day.toISOString().slice(5, 10));
    }
    expect(early).toEqual(["01-05", "03-25", "04-30", "05-05", "11-05"]);
    expect([open("2027-01-05T11:59:00Z"), open("2027-01-05T12:00:00Z")]).toEqual([true, false]);
  });
});

describe("closeAfter", () => {
  it("is the next trading day's close, over a weekend, a holiday and an early one", () => {
    const at = (day: string, market = NEW_YORK) => closeAfter(market, day).toISOString().slice(0, 16);
    expect([at("2026-12-22"), at("2026-12-23"), at("2026-12-24"), at("2026-12-28")]).toEqual(["2026-12-23T21:00", "2026-12-24T18:00", "2026-12-28T21:00", "2026-12-29T21:00"]);
    expect(at("2026-07-16")).toBe("2026-07-17T20:00");
    expect(nextUsMarketChange(new Date("2026-12-28T15:00:00Z"))).toEqual(closeAfter(NEW_YORK, "2026-12-24"));
    expect([at("2026-12-23", STOCKHOLM), at("2026-12-30", STOCKHOLM), at("2026-07-16", STOCKHOLM)]).toEqual(["2026-12-28T16:30", "2027-01-04T16:30", "2026-07-17T15:30"]);
  });
});
