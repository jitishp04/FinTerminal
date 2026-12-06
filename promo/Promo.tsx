// The promo: a hook, the name, the command bar, six features, the whole terminal, and where to find it.
// The app's clips come from `npm run promo`, which shoots them into promo/public/clips.
import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, Series, useCurrentFrame } from "remotion";
import { AppWindow, Backdrop, FadeOut, useRise, Words, type Zoom } from "./parts";
import { COLORS, MONO, SANS } from "./theme";

export const FPS = 30;

// Scene lengths, in frames. The features start at frame 316 (10.5 s): scripts/promo.mjs makes the GIF from the first three.
const HOOK = 96;
const LOGO = 90;
const COMMAND = 130;
const FEATURE = 110;
const GRID = 120;
const END = 104;

interface Feature {
  clip: string;
  /** The command that opened it, shown as a badge. */
  code: string;
  title: string;
  line: string;
  zoom: Zoom;
}

const FEATURES: Feature[] = [
  {
    clip: "gp",
    code: "NVDA GP",
    title: "Charts that keep up.",
    line: "Candles, moving averages and volume, from one day to five years.",
    zoom: { from: 1.05, to: 1.25, x: 0.5, y: 0.45 },
  },
  {
    clip: "ths",
    code: "NVDA THS",
    title: "Check your thesis.",
    line: "Weekly trend, relative strength, RSI and buy signals in one view.",
    // Toward the right, where the summary sits beside the chart.
    zoom: { from: 1.05, to: 1.25, x: 1, y: 0.35 },
  },
  {
    clip: "dca",
    code: "NVDA DCA",
    title: "Know when to buy more.",
    line: "Buy zones from 1X to 4X, backtested against plain monthly DCA.",
    zoom: { from: 1.7, to: 1.15, x: 0, y: 0.1 },
  },
  {
    clip: "val",
    code: "VAL",
    title: "Is the market expensive?",
    line: "Trailing and forward P/E for the S&P 500 and Nasdaq-100.",
    zoom: { from: 1.9, to: 1.75, x: 0, y: 0.08 },
  },
  {
    clip: "fa",
    code: "AAPL FA",
    title: "Straight from the filings.",
    line: "Income statement, balance sheet and cash flow from SEC EDGAR.",
    zoom: { from: 1.15, to: 1.4, x: 0, y: 0.3 },
  },
  {
    clip: "crypto",
    code: "CRYPTO",
    title: "Live, as it happens.",
    line: "Prices stream in from Coinbase and Finnhub.",
    zoom: { from: 1.4, to: 1.6, x: 0, y: 0.12 },
  },
];

export const PROMO_FRAMES = HOOK + LOGO + COMMAND + FEATURES.length * FEATURE + GRID + END;

const headline = (size: number): CSSProperties => ({ fontSize: size, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.08 });
const centered: CSSProperties = { justifyContent: "center", alignItems: "center" };

export function Promo() {
  return (
    <AbsoluteFill style={{ fontFamily: SANS, color: COLORS.foreground }}>
      <Backdrop />
      <Series>
        <Series.Sequence durationInFrames={HOOK / 2} name="Hook">
          <Statement text="Markets move *fast.*" length={HOOK / 2} />
        </Series.Sequence>
        <Series.Sequence durationInFrames={HOOK / 2} name="Hook">
          <Statement text="Your terminal should *keep* *up.*" length={HOOK / 2} />
        </Series.Sequence>
        <Series.Sequence durationInFrames={LOGO} name="Name">
          <Name />
        </Series.Sequence>
        <Series.Sequence durationInFrames={COMMAND} name="Command bar">
          <CommandBar />
        </Series.Sequence>
        {FEATURES.map((feature, i) => (
          <Series.Sequence key={feature.clip} durationInFrames={FEATURE} name={feature.code}>
            <FeatureScene feature={feature} index={i} />
          </Series.Sequence>
        ))}
        <Series.Sequence durationInFrames={GRID} name="Whole terminal">
          <WholeTerminal />
        </Series.Sequence>
        <Series.Sequence durationInFrames={END} name="End">
          <End />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
}

/** Its children rising and fading in, from `delay` frames. */
function Rise({ delay = 0, children }: { delay?: number; children: ReactNode }) {
  const t = useRise(delay);
  return <div style={{ opacity: t, transform: `translateY(${(1 - t) * 24}px)` }}>{children}</div>;
}

function Statement({ text, length }: { text: string; length: number }) {
  return (
    <FadeOut length={length} frames={6}>
      <AbsoluteFill style={centered}>
        <Words text={text} style={{ ...headline(132), justifyContent: "center" }} />
      </AbsoluteFill>
    </FadeOut>
  );
}

/** FINTERMINAL in amber, its letters drawing together. */
function Wordmark({ size }: { size: number }) {
  const t = useRise(0, 30);
  const spacing = 0.6 - 0.46 * t;
  return (
    <div
      style={{
        fontFamily: MONO,
        fontWeight: 600,
        fontSize: size,
        color: COLORS.amber,
        letterSpacing: `${spacing}em`,
        // Letter spacing trails the last letter too; this keeps the word centred.
        paddingLeft: `${spacing}em`,
        opacity: t,
        textShadow: `0 0 ${50 * t}px #ffa02880`,
      }}
    >
      FINTERMINAL
    </div>
  );
}

const label: CSSProperties = { fontFamily: MONO, fontSize: 24, letterSpacing: "0.2em", textTransform: "uppercase" };

function Name() {
  return (
    <FadeOut length={LOGO}>
      <AbsoluteFill style={{ ...centered, gap: 30 }}>
        <Wordmark size={150} />
        <Words text="A pro market terminal that runs on your own PC." delay={18} stagger={2} style={{ fontSize: 46, fontWeight: 500, justifyContent: "center" }} />
        <Rise delay={38}>
          <span style={{ ...label, color: COLORS.amber }}>Free data · No subscription · Open source</span>
        </Rise>
      </AbsoluteFill>
    </FadeOut>
  );
}

function CommandBar() {
  const t = useRise(0);
  return (
    <FadeOut length={COMMAND}>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 60 }}>
        <Words text="One command bar." style={{ ...headline(76), justifyContent: "center" }} />
        <Words
          text="Type a ticker and a function code, like *NVDA* *THS.*"
          delay={8}
          stagger={2}
          style={{ fontSize: 34, fontWeight: 500, color: COLORS.muted, marginTop: 14, justifyContent: "center" }}
        />
        <div style={{ marginTop: 44, perspective: 2400 }}>
          <AppWindow
            clip="command"
            width={1320}
            length={COMMAND}
            // Close on the command bar while it's typed into, then out to the panel it opens.
            zoom={{ from: 1.9, to: 1, x: 0.1, y: 0, frames: [50, 85] }}
            style={{ opacity: t, transform: `translateY(${(1 - t) * 200}px) rotateX(${8 + 14 * (1 - t)}deg)` }}
          />
        </div>
      </AbsoluteFill>
    </FadeOut>
  );
}

function FeatureScene({ feature, index }: { feature: Feature; index: number }) {
  const t = useRise(0);
  // The window alternates sides, turned toward the text.
  const side = index % 2 === 0 ? 1 : -1;
  return (
    <FadeOut length={FEATURE} frames={10}>
      <AbsoluteFill style={{ flexDirection: side === 1 ? "row" : "row-reverse", alignItems: "center", padding: "0 100px", gap: 60 }}>
        <div style={{ width: 540, flexShrink: 0 }}>
          <Rise>
            <span style={{ ...label, fontSize: 22, color: COLORS.amber, border: "1px solid #ffa02866", backgroundColor: "#ffa02814", borderRadius: 6, padding: "6px 14px" }}>
              {feature.code}
            </span>
          </Rise>
          <Words text={feature.title} delay={4} style={{ ...headline(70), marginTop: 30 }} />
          <Words text={feature.line} delay={12} stagger={1} style={{ fontSize: 30, fontWeight: 500, lineHeight: 1.35, color: COLORS.muted, marginTop: 22 }} />
        </div>
        <div style={{ perspective: 2200 }}>
          <AppWindow
            clip={feature.clip}
            width={1060}
            length={FEATURE}
            zoom={feature.zoom}
            style={{ opacity: t, transform: `translateX(${side * (1 - t) * 300}px) rotateY(${-side * (8 + 22 * (1 - t))}deg)` }}
          />
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 48 }}>
        <div style={{ display: "flex", gap: 10 }}>
          {FEATURES.map((each, i) => (
            <span key={each.clip} style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: i === index ? COLORS.amber : COLORS.border }} />
          ))}
        </div>
      </AbsoluteFill>
    </FadeOut>
  );
}

/** A number counting up to `value` from `delay` frames, over a label. */
function Stat({ value, prefix = "", label: text, delay }: { value: number; prefix?: string; label: string; delay: number }) {
  const frame = useCurrentFrame();
  const shown = Math.round(value * interpolate(frame, [delay, delay + 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }));
  return (
    <Rise delay={delay}>
      <div style={{ textAlign: "center" }}>
        <div style={{ ...headline(84), color: COLORS.amber }}>
          {prefix}
          {shown}
        </div>
        <div style={{ ...label, fontSize: 22, color: COLORS.muted, marginTop: 6 }}>{text}</div>
      </div>
    </Rise>
  );
}

function WholeTerminal() {
  const t = useRise(0);
  return (
    <FadeOut length={GRID}>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 56 }}>
        <AppWindow
          clip="grid"
          width={1240}
          length={GRID}
          // From the first panel out to all four.
          zoom={{ from: 2, to: 1, x: 0, y: 0, frames: [8, 56] }}
          style={{ opacity: t, transform: `scale(${0.94 + 0.06 * t})` }}
        />
        <div style={{ display: "flex", gap: 170, marginTop: 40 }}>
          <Stat value={22} label="functions" delay={40} />
          <Stat value={8} label="free data sources" delay={48} />
          <Stat value={0} prefix="$" label="a month" delay={56} />
        </div>
      </AbsoluteFill>
    </FadeOut>
  );
}

function End() {
  return (
    <AbsoluteFill style={{ ...centered, gap: 28 }}>
      <Wordmark size={120} />
      <Words text="Open source on GitHub." delay={14} style={{ fontSize: 54, fontWeight: 700, justifyContent: "center" }} />
      <Rise delay={24}>
        <span style={{ fontFamily: MONO, fontSize: 34, color: COLORS.amber }}>github.com/jitishp04/FinTerminal</span>
      </Rise>
      <Rise delay={34}>
        <span style={{ ...label, fontSize: 20, color: COLORS.muted }}>Next.js · TypeScript · lightweight-charts</span>
      </Rise>
    </AbsoluteFill>
  );
}
