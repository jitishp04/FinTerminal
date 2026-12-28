"use client";

import dynamic from "next/dynamic";
import type { Command } from "@/lib/commands";
import { FILING_FILTERS } from "@/lib/filings";
import { MONITORS } from "@/lib/monitors";
import { Help } from "./functions/Help";

// Data panels fetch in the browser (and the chart draws on a canvas), so they never render on the server.
const PriceChart = dynamic(() => import("./functions/PriceChart").then((m) => m.PriceChart), {
  ssr: false,
  loading: () => <p className="text-muted">Loading chart…</p>,
});
const CompanyOverview = dynamic(() => import("./functions/CompanyOverview").then((m) => m.CompanyOverview), {
  ssr: false,
  loading: () => <p className="text-muted">Loading overview…</p>,
});
const FinancialStatements = dynamic(
  () => import("./functions/FinancialStatements").then((m) => m.FinancialStatements),
  { ssr: false, loading: () => <p className="text-muted">Loading statements…</p> },
);
const InsiderActivity = dynamic(() => import("./functions/InsiderActivity").then((m) => m.InsiderActivity), {
  ssr: false,
  loading: () => <p className="text-muted">Loading insider trades…</p>,
});
const FilingsList = dynamic(() => import("./functions/FilingsList").then((m) => m.FilingsList), {
  ssr: false,
  loading: () => <p className="text-muted">Loading filings…</p>,
});
const DcaOptimizer = dynamic(() => import("./functions/DcaOptimizer").then((m) => m.DcaOptimizer), {
  ssr: false,
  loading: () => <p className="text-muted">Loading price history…</p>,
});
const DcfValuation = dynamic(() => import("./functions/DcfValuation").then((m) => m.DcfValuation), {
  ssr: false,
  loading: () => <p className="text-muted">Loading filings and prices…</p>,
});
const ThesisCheck = dynamic(() => import("./functions/ThesisCheck").then((m) => m.ThesisCheck), {
  ssr: false,
  loading: () => <p className="text-muted">Loading weekly history…</p>,
});
const OptionsMonitor = dynamic(() => import("./functions/OptionsMonitor").then((m) => m.OptionsMonitor), {
  ssr: false,
  loading: () => <p className="text-muted">Loading the option chain…</p>,
});
const NewsFeed = dynamic(() => import("./functions/NewsFeed").then((m) => m.NewsFeed), {
  ssr: false,
  loading: () => <p className="text-muted">Loading headlines…</p>,
});
const MacroDashboard = dynamic(() => import("./functions/MacroDashboard").then((m) => m.MacroDashboard), {
  ssr: false,
  loading: () => <p className="text-muted">Loading indicators…</p>,
});
const MacroChart = dynamic(() => import("./functions/MacroChart").then((m) => m.MacroChart), {
  ssr: false,
  loading: () => <p className="text-muted">Loading chart…</p>,
});
const YieldCurve = dynamic(() => import("./functions/YieldCurve").then((m) => m.YieldCurve), {
  ssr: false,
  loading: () => <p className="text-muted">Loading yield curve…</p>,
});
const Watchlist =dynamic(() => import("./functions/Watchlist").then((m) => m.Watchlist), {
  ssr: false,
  loading: () => <p className="text-muted">Loading watchlist…</p>,
});
const RuleSignals = dynamic(() => import("./functions/RuleSignals").then((m) => m.RuleSignals), {
  ssr: false,
  loading: () => <p className="text-muted">Loading your signals…</p>,
});
const Home = dynamic(() => import("./functions/Home").then((m) => m.Home), {
  ssr: false,
  loading: () => <p className="text-muted">Loading…</p>,
});
const Portfolio = dynamic(() => import("./functions/Portfolio").then((m) => m.Portfolio), {
  ssr: false,
  loading: () => <p className="text-muted">Loading your portfolio…</p>,
});
const Brief = dynamic(() => import("./functions/Brief").then((m) => m.Brief), {
  ssr: false,
  loading: () => <p className="text-muted">Loading your brief…</p>,
});
const QuoteMonitor = dynamic(() => import("./functions/QuoteMonitor").then((m) => m.QuoteMonitor), {
  ssr: false,
  loading: () => <p className="text-muted">Loading prices…</p>,
});
const MarketsToday = dynamic(() => import("./functions/MarketsToday").then((m) => m.MarketsToday), {
  ssr: false,
  loading: () => <p className="text-muted">Loading markets…</p>,
});
const Sectors = dynamic(() => import("./functions/Sectors").then((m) => m.Sectors), {
  ssr: false,
  loading: () => <p className="text-muted">Loading sectors…</p>,
});
const Heatmap = dynamic(() => import("./functions/Heatmap").then((m) => m.Heatmap), {
  ssr: false,
  loading: () => <p className="text-muted">Loading the map…</p>,
});
const SectorRotation = dynamic(() => import("./functions/SectorRotation").then((m) => m.SectorRotation), {
  ssr: false,
  loading: () => <p className="text-muted">Loading sectors…</p>,
});
const EquityScreener = dynamic(() => import("./functions/EquityScreener").then((m) => m.EquityScreener), {
  ssr: false,
  loading: () => <p className="text-muted">Loading the screener…</p>,
});
const MarketValuation = dynamic(() => import("./functions/MarketValuation").then((m) => m.MarketValuation), {
  ssr: false,
  loading: () => <p className="text-muted">Loading valuations…</p>,
});
const TopMovers = dynamic(() => import("./functions/TopMovers").then((m) => m.TopMovers), {
  ssr: false,
  loading: () => <p className="text-muted">Loading movers…</p>,
});

const Playground = dynamic(() => import("./functions/Playground").then((m) => m.Playground), {
  ssr: false,
  loading: () => <p className="text-muted">Loading the playground…</p>,
});

const Settings = dynamic(() => import("./functions/Settings").then((m) => m.Settings), {
  ssr: false,
  loading: () => <p className="text-muted">Loading settings…</p>,
});

export function FunctionView({ command, onOpen }: { command: Command; onOpen: (command: Command) => void }) {
  if (command.fn === "HELP") return <Help onOpen={onOpen} />;
  if (command.fn === "SET") return <Settings />;
  if (command.fn === "GP" && command.symbol) return <PriceChart symbol={command.symbol} />;
  if (command.fn === "DES" && command.symbol) return <CompanyOverview symbol={command.symbol} />;
  if (command.fn === "FA" && command.symbol) return <FinancialStatements symbol={command.symbol} />;
  if (command.fn === "CF" && command.symbol) return <FilingsList symbol={command.symbol} filters={FILING_FILTERS} />;
  if (command.fn === "INS" && command.symbol) return <InsiderActivity symbol={command.symbol} />;
  if (command.fn === "DCA" && command.symbol) return <DcaOptimizer symbol={command.symbol} />;
  if (command.fn === "DCF" && command.symbol) return <DcfValuation symbol={command.symbol} />;
  // Keyed, so another symbol starts from its own first view.
  if (command.fn === "THS" && command.symbol) return <ThesisCheck key={command.symbol} symbol={command.symbol} />;
  // Keyed, so another symbol starts from its own nearest expiration.
  if (command.fn === "OMON" && command.symbol) return <OptionsMonitor key={command.symbol} symbol={command.symbol} />;
  if (command.fn === "ECO") {
    return command.args[0] ? <MacroChart id={command.args[0]} /> : <MacroDashboard onOpen={onOpen} />;
  }
  if (command.fn === "CURV") return <YieldCurve />;
  if (command.fn === "W") return command.args[0] === "SIGNALS" ? <RuleSignals onOpen={onOpen} /> : <Watchlist onOpen={onOpen} />;
  if (command.fn === "HOME") return <Home onOpen={onOpen} />;
  if (command.fn === "PORT") return <Portfolio view={command.args[0]} onOpen={onOpen} />;
  if (command.fn === "BRIEF") return <Brief onOpen={onOpen} />;
  if (command.fn === "WEI") return <MarketsToday onOpen={onOpen} />;
  if (command.fn === "SECT") return <Sectors onOpen={onOpen} />;
  if (command.fn === "MAP") return <Heatmap onOpen={onOpen} />;
  if (command.fn === "ROT") return <SectorRotation onOpen={onOpen} />;
  if (command.fn === "MOST") return <TopMovers onOpen={onOpen} />;
  if (command.fn === "VAL") return <MarketValuation />;
  if (command.fn === "EQS") return <EquityScreener onOpen={onOpen} />;
  if (command.fn === "LAB") return <Playground view={command.args[0]} />;
  // Keyed, so a symbol's news and the market's keep their own topic and scroll.
  if (command.fn === "N") return <NewsFeed key={command.symbol ?? ""} symbol={command.symbol} />;
  const monitor = MONITORS[command.fn];
  return monitor ? <QuoteMonitor groups={monitor} onOpen={onOpen} /> : null;
}
