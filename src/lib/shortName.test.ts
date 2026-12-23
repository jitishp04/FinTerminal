import { describe, expect, it } from "vitest";
import { shortName } from "./shortName";

describe("shortName", () => {
  it.each([
    ["The Coca-Cola Company", "Coca-Cola"],
    ["PepsiCo, Inc.", "PepsiCo"],
    ["McDonald's Corporation", "McDonald's"],
    ["JPMorgan Chase & Co.", "JPMorgan Chase"],
    ["Merck & Co., Inc.", "Merck"],
    ["The Procter & Gamble Company", "Procter & Gamble"],
    ["Vodafone Group Public Limited Company", "Vodafone Group"],
    ["AB Volvo (publ)", "Volvo"],
    ["Atlas Copco AB (publ)", "Atlas Copco"],
    ["Telefonaktiebolaget LM Ericsson (publ)", "Ericsson"],
    ["H & M Hennes & Mauritz AB (publ)", "H&M"],
    ["Novo Nordisk A/S", "Novo Nordisk"],
    ["ASML Holding N.V.", "ASML Holding"],
    ["Black Stone Minerals, L.P.", "Black Stone Minerals"],
    ["State Street SPDR S&P 500 ETF Trust", "State Street SPDR S&P 500 ETF"],
  ])("calls %s %s", (name, short) => expect(shortName(name)).toBe(short));

  it.each(["Johnson & Johnson", "S&P 500", "Costco", "AT&T", "Bitcoin USD", "KO", "The Company", "Handelsbanken Global Index", ""])("leaves %j something to go by", (name) => {
    expect(shortName(name)).toBe(name === "The Company" ? "The" : name);
  });
});
