// The chapter on Claude. What it shows is real: `npm run demo` records Claude Code's answer through the MCP tools and
// a filing search beside the clips, and the phone shows a brief from a scheduled cloud run of public symbols.
import type { CSSProperties, ReactNode } from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { CLAUDE, type Copy } from "./features";
import { Split, useRecorded, Window } from "./parts";
import { COLORS, MONO } from "./theme";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const WIDTH = 1060;

/** 0 before frame `from`, rising to 1 at `to`. */
const progress = (frame: number, from: number, to: number) => interpolate(frame, [from, to], [0, 1], CLAMP);

/** How a visual comes in from its side, as the app's windows do. */
const slideIn = (side: 1 | -1, t: number): CSSProperties => ({
  opacity: t,
  transform: `translateX(${side * (1 - t) * 300}px)`,
});

interface Scene {
  index: number;
  of: number;
  length: number;
}

function Scene({ copy, index, of, length, children }: Scene & { copy: Copy; children: (side: 1 | -1, t: number) => ReactNode }) {
  return (
    <Split code={copy.code} title={copy.title} line={copy.line} index={index} of={of} length={length}>
      {children}
    </Split>
  );
}

interface Answer {
  question: string;
  model?: string;
  calls: { name: string; input: Record<string, unknown> }[];
  answer: string;
}

/** Claude's answer without Markdown's marks, cut at a sentence to what fits. */
export function plain(answer: string, limit = 430): string {
  const text = answer
    .replace(/\*\*|__|`/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
  return end > 0 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

/** A tool's arguments as Claude Code shows them: symbol: "NVDA". */
const args = (input: Record<string, unknown>) =>
  Object.entries(input)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(", ");

/** A question typed to Claude Code, the FinTerminal tools it calls, and its answer. */
export function McpScene(scene: Scene) {
  const frame = useCurrentFrame();
  const recorded = useRecorded<Answer>("mcp.json");
  if (!recorded) return null;
  const { question, model, calls } = recorded;
  const typed = question.slice(0, Math.round(question.length * progress(frame, 10, 40)));
  const answer = plain(recorded.answer);
  const answerFrom = 48 + calls.length * 10;
  const shown = Math.round(answer.length * progress(frame, answerFrom, scene.length - 20));
  return (
    <Scene copy={CLAUDE.mcp} {...scene}>
      {(side, t) => (
        <Window title={`claude -p · ${model ?? "Claude"} · MCP: finterminal`} width={WIDTH} style={slideIn(side, t)}>
          <div style={{ padding: "28px 36px", fontFamily: MONO, fontSize: 23, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
            <div>
              <span style={{ color: COLORS.accent }}>{"> "}</span>
              {typed}
              {frame < 44 && <span style={{ color: COLORS.accent, opacity: Math.floor(frame / 8) % 2 }}>▌</span>}
            </div>
            {calls.map((call, i) => (
              <div key={i} style={{ opacity: progress(frame, 44 + i * 10, 50 + i * 10), marginTop: i === 0 ? 16 : 4 }}>
                <span style={{ color: COLORS.accent }}>● </span>
                <span style={{ color: COLORS.muted }}>finterminal · </span>
                <span style={{ color: COLORS.accent }}>{call.name}</span>
                <span style={{ color: COLORS.muted }}>({args(call.input)})</span>
              </div>
            ))}
            <div style={{ marginTop: 16, color: COLORS.foreground }}>{answer.slice(0, shown)}</div>
          </div>
        </Window>
      )}
    </Scene>
  );
}

/** A line of a brief and what the check makes of it: a chip that comes in `chip` frames after the line. */
function CheckRow({ at, text, verdict, ok, quote = false }: { at: number; text: ReactNode; verdict: string; ok: boolean; quote?: boolean }) {
  const frame = useCurrentFrame();
  const row = progress(frame, at, at + 8);
  const chip = progress(frame, at + 10, at + 16);
  const color = ok ? COLORS.muted : COLORS.warn;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 24,
        padding: "22px 0",
        borderBottom: `1px solid ${COLORS.border}`,
        opacity: row,
        transform: `translateY(${(1 - row) * 16}px)`,
      }}
    >
      <span style={{ fontSize: 24, fontStyle: quote ? "italic" : undefined }}>{text}</span>
      <span style={{ fontFamily: MONO, fontSize: 17, color, whiteSpace: "nowrap", opacity: chip }}>
        {ok ? "✓" : "✗"} {verdict}
      </span>
    </div>
  );
}

/** Lines of a brief checked against the report and the filings, with one figure caught and put right. */
export function CheckScene(scene: Scene) {
  const frame = useCurrentFrame();
  // From the sample brief, and MSFT's row in it (-2% from its 40-week line); +12% is the kind of slip the check catches.
  const fixed = frame >= 84;
  const resent = progress(frame, 64, 70) * (1 - progress(frame, 82, 86));
  return (
    <Scene copy={CLAUDE.check} {...scene}>
      {(side, t) => (
        <Window title="scripts/briefCheck.mjs" width={WIDTH} style={slideIn(side, t)}>
          <div style={{ padding: "14px 34px", display: "flex", flexDirection: "column" }}>
            <CheckRow at={8} text="KO · DCA zone changed from Light trim to 1X Add." verdict="both zones in KO's row" ok />
            <CheckRow at={18} text="KO · 8-K, 2026-11-23" verdict="the date EDGAR gives" ok />
            <CheckRow at={28} text="“…will become executive vice president and chief financial officer…”" verdict="word for word in the 8-K" ok quote />
            <CheckRow
              at={40}
              text={
                <>
                  MSFT · 2X Buy, with the close <span style={{ color: fixed ? COLORS.accent : COLORS.warn, fontWeight: 500 }}>{fixed ? "-2%" : "+12%"}</span> from its 40-week
                  line.
                </>
              }
              verdict={fixed ? "in MSFT's row" : "+12% isn't in MSFT's row"}
              ok={fixed}
            />
            <div style={{ fontFamily: MONO, fontSize: 18, color: COLORS.muted, textAlign: "right", marginTop: 18, opacity: resent }}>↻ sent back to Claude, told what was wrong</div>
          </div>
        </Window>
      )}
    </Scene>
  );
}

interface Search {
  query: string;
  symbols: string[];
  passages: { symbol: string; form: string; filed: string; section: string | null; text: string }[];
}

/** About `size` characters of `text` around the first of `words`, cut at spaces. */
export function excerpt(text: string, words: string[], size = 230): string {
  const lower = text.toLowerCase();
  const hit = Math.min(...words.map((word) => lower.indexOf(word.toLowerCase())).filter((i) => i >= 0), text.length);
  const start = hit === text.length ? 0 : Math.max(0, text.lastIndexOf(" ", Math.max(0, hit - 70)) + 1);
  const end = start + size >= text.length ? text.length : text.lastIndexOf(" ", start + size);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

/** `text`, muted, with each of `words` in white. */
function Marked({ text, words }: { text: string; words: string[] }) {
  const pattern = new RegExp(`(${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(pattern).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} style={{ color: COLORS.accent, fontWeight: 500 }}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** A search of the filings, typed, and the passages it finds. */
export function SearchScene(scene: Scene) {
  const frame = useCurrentFrame();
  const recorded = useRecorded<Search>("search.json");
  if (!recorded) return null;
  const words = recorded.query.split(" ");
  const typed = recorded.query.slice(0, Math.round(recorded.query.length * progress(frame, 8, 30)));
  return (
    <Scene copy={CLAUDE.search} {...scene}>
      {(side, t) => (
        <Window title="search_filings" width={WIDTH} style={slideIn(side, t)}>
          <div style={{ padding: "26px 32px", display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: MONO, fontSize: 24 }}>
              <span style={{ flex: 1, padding: "10px 16px", borderRadius: 8, border: `1px solid ${COLORS.muted}` }}>
                <span style={{ color: COLORS.muted }}>query: </span>“{typed}”
              </span>
              {recorded.symbols.map((symbol) => (
                <span key={symbol} style={{ padding: "8px 14px", borderRadius: 6, border: `1px solid ${COLORS.border}`, color: COLORS.accent }}>
                  {symbol}
                </span>
              ))}
            </div>
            {recorded.passages.map((passage, i) => {
              const shown = progress(frame, 36 + i * 10, 44 + i * 10);
              return (
                <div
                  key={i}
                  style={{
                    paddingTop: 14,
                    borderTop: `1px solid ${COLORS.border}`,
                    opacity: shown,
                    transform: `translateY(${(1 - shown) * 14}px)`,
                  }}
                >
                  <div style={{ fontSize: 18, fontWeight: 500 }}>
                    {passage.symbol} · {passage.form} · filed {passage.filed}
                    {passage.section ? ` · ${passage.section}` : ""}
                  </div>
                  <div style={{ fontSize: 20, lineHeight: 1.4, color: COLORS.muted, marginTop: 6 }}>
                    <Marked text={excerpt(passage.text, words)} words={words} />
                  </div>
                </div>
              );
            })}
          </div>
        </Window>
      )}
    </Scene>
  );
}

/** From the brief a scheduled cloud run wrote on 12 December 2026, of 20 public symbols. */
const CLOUD_BRIEF = {
  date: "2026-12-12",
  rows: [
    ["AVGO", "350.80", "4X Extreme buy"],
    ["COST", "1048.88", "1X Add"],
    ["META", "687.34", "1X Add"],
    ["CVX", "198.47", "2X Buy"],
  ],
  since: "2026-12-11",
  symbol: "CVX",
  changes: ["DCA zone: 1X Add to 2X Buy.", "Trend: Uptrend to Mixed.", "Close crossed below its 40-week line."],
};

const STEPS = ["Clone FinTerminal", "Build it, serve it on the VM", "Claude writes what changed", "Code checks every figure", "Delete everything"];

const arrow = (frame: number, at: number) => (
  <span style={{ fontSize: 40, color: COLORS.accent, opacity: progress(frame, at, at + 8) }}>→</span>
);

/** The schedule starting a cloud machine, its steps ticking off, and the brief on a phone. */
export function CloudScene(scene: Scene) {
  const frame = useCurrentFrame();
  const phone = progress(frame, 82, 96);
  const card: CSSProperties = { borderRadius: 10, border: `1px solid ${COLORS.edge}`, backgroundColor: COLORS.panel };
  return (
    <Scene copy={CLAUDE.cloud} {...scene}>
      {(side, t) => (
        <div style={{ width: WIDTH, display: "flex", alignItems: "center", gap: 22, ...slideIn(side, t) }}>
          <div style={{ ...card, width: 190, padding: "26px 20px", textAlign: "center" }}>
            <div style={{ fontSize: 20, color: COLORS.muted }}>Scheduled</div>
            <div style={{ fontSize: 58, fontWeight: 500, letterSpacing: "-0.03em", marginTop: 4 }}>10:50</div>
            <div style={{ fontSize: 24, marginTop: 4 }}>Mon–Fri</div>
          </div>
          {arrow(frame, 10)}
          <div style={{ ...card, width: 410, padding: "22px 24px" }}>
            <div style={{ fontSize: 22, fontWeight: 500 }}>A fresh cloud machine</div>
            <div style={{ fontFamily: MONO, fontSize: 18, color: COLORS.muted, marginTop: 4 }}>npm run brief:cloud</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 18 }}>
              {STEPS.map((step, i) => {
                const done = progress(frame, 18 + i * 12, 22 + i * 12);
                return (
                  <div key={step} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 21, opacity: 0.35 + 0.65 * done }}>
                    <span style={{ width: 24, fontFamily: MONO, color: COLORS.accent }}>{done > 0.5 ? "✓" : "○"}</span>
                    {step}
                  </div>
                );
              })}
            </div>
          </div>
          {arrow(frame, 76)}
          <div
            style={{
              width: 290,
              height: 560,
              borderRadius: 40,
              border: `3px solid ${COLORS.edge}`,
              backgroundColor: COLORS.background,
              padding: "22px 18px",
              opacity: phone,
              transform: `translateY(${(1 - phone) * 60}px)`,
            }}
          >
            <div style={{ width: 90, height: 6, borderRadius: 3, backgroundColor: COLORS.border, margin: "0 auto 16px" }} />
            <div style={{ fontSize: 13, color: COLORS.muted }}>Claude · FinTerminal daily brief</div>
            <div style={{ fontSize: 19, fontWeight: 500, marginTop: 10 }}>Brief for {CLOUD_BRIEF.date}</div>
            <div style={{ marginTop: 10, fontFamily: MONO, fontSize: 12, border: `1px solid ${COLORS.border}`, borderRadius: 6 }}>
              {[["Symbol", "Close", "DCA zone"], ...CLOUD_BRIEF.rows].map((row, i) => (
                <div key={row[0]} style={{ display: "grid", gridTemplateColumns: "52px 64px 1fr", padding: "5px 8px", borderTop: i ? `1px solid ${COLORS.border}` : undefined, color: i ? COLORS.foreground : COLORS.muted }}>
                  {row.map((cell) => (
                    <span key={cell}>{cell}</span>
                  ))}
                </div>
              ))}
            </div>
            <div style={{ fontSize: 15, fontWeight: 500, marginTop: 14 }}>Changes since {CLOUD_BRIEF.since}</div>
            <div style={{ fontSize: 14, fontWeight: 500, marginTop: 8 }}>{CLOUD_BRIEF.symbol}</div>
            {CLOUD_BRIEF.changes.map((change) => (
              <div key={change} style={{ fontSize: 13, lineHeight: 1.45, marginTop: 4 }}>
                • {change}
              </div>
            ))}
          </div>
        </div>
      )}
    </Scene>
  );
}

/** A score counting up to `value` of `of` from frame `at`, with what it counts. */
function Score({ value, of, text, at }: { value: number; of: number; text: string; at: number }) {
  const frame = useCurrentFrame();
  const t = progress(frame, at, at + 8);
  const count = Math.round(value * interpolate(frame, [at, at + 24], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) }));
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 28, opacity: t, transform: `translateY(${(1 - t) * 20}px)` }}>
      <span style={{ width: 290, textAlign: "right", fontSize: 96, fontWeight: 500, letterSpacing: "-0.035em" }}>
        {count}/{of}
      </span>
      <span style={{ fontSize: 30, lineHeight: 1.3, color: COLORS.muted, maxWidth: 600 }}>{text}</span>
    </div>
  );
}

/** The scores the evals keep as baselines. */
export function EvalScene(scene: Scene) {
  return (
    <Scene copy={CLAUDE.evals} {...scene}>
      {(side, t) => (
        <div style={{ width: WIDTH, display: "flex", flexDirection: "column", gap: 34, ...slideIn(side, t) }}>
          {CLAUDE.scores.map((score, i) => (
            <Score key={score.text} {...score} at={10 + i * 12} />
          ))}
        </div>
      )}
    </Scene>
  );
}
