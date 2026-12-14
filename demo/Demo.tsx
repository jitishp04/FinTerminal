// The demo: a hook, the name, the command bar, a chapter on stocks, one on the market and one on Claude, a wall of
// the rest, the whole terminal, and where to find it. What it says is in features.ts.
// The app's clips come from `npm run demo`, which shoots them into demo/public/clips.
import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, Series, useCurrentFrame } from "remotion";
import { CheckScene, CloudScene, EvalScene, McpScene, SearchScene } from "./ai";
import { CHAPTERS, CLAUDE, type Feature, MORE } from "./features";
import { AppWindow, Backdrop, FadeOut, headline, label, Rise, Split, Tile, useRise, Words } from "./parts";
import { COLORS, MONO, SANS } from "./theme";

export const FPS = 30;

// Scene lengths, in frames.
const HOOK = 96;
const LOGO = 90;
const COMMAND = 130;
const CHAPTER = 50;
const FEATURE = 80;
const WALL = 150;
const GRID = 120;
const END = 104;

/** The Claude chapter's scenes, with their lengths in frames. */
const CLAUDE_SCENES: { name: string; length: number; Scene: (props: { index: number; of: number; length: number }) => ReactNode }[] = [
  { name: "MCP", length: 140, Scene: McpScene },
  { name: "BRIEF", length: 95, Scene: (props) => <FeatureScene feature={CLAUDE.brief} {...props} /> },
  { name: "Checked", length: 120, Scene: CheckScene },
  { name: "Search", length: 115, Scene: SearchScene },
  { name: "Cloud", length: 140, Scene: CloudScene },
  { name: "Evals", length: 100, Scene: EvalScene },
];

export const DEMO_FRAMES =
  HOOK +
  LOGO +
  COMMAND +
  CHAPTERS.reduce((sum, chapter) => sum + CHAPTER + chapter.features.length * FEATURE, 0) +
  CHAPTER +
  CLAUDE_SCENES.reduce((sum, scene) => sum + scene.length, 0) +
  WALL +
  GRID +
  END;

const centered: CSSProperties = { justifyContent: "center", alignItems: "center" };

export function Demo() {
  return (
    <AbsoluteFill style={{ fontFamily: SANS, color: COLORS.foreground }}>
      <Backdrop />
      <Series>
        <Series.Sequence durationInFrames={HOOK / 2} name="Hook">
          {/* Already in place on the first frame, which a player shows before it plays. */}
          <Statement text="Markets move *fast.*" length={HOOK / 2} delay={-30} />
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
        {CHAPTERS.flatMap((chapter) => [
          <Series.Sequence key={chapter.title} durationInFrames={CHAPTER} name={chapter.title.replaceAll("*", "")}>
            <Statement text={chapter.title} length={CHAPTER} size={104} />
          </Series.Sequence>,
          ...chapter.features.map((feature, i) => (
            <Series.Sequence key={feature.clip} durationInFrames={FEATURE} name={feature.code}>
              <FeatureScene feature={feature} index={i} of={chapter.features.length} />
            </Series.Sequence>
          )),
        ])}
        <Series.Sequence durationInFrames={CHAPTER} name={CLAUDE.title.replaceAll("*", "")}>
          <Statement text={CLAUDE.title} length={CHAPTER} size={104} />
        </Series.Sequence>
        {CLAUDE_SCENES.map(({ name, length, Scene }, i) => (
          <Series.Sequence key={name} durationInFrames={length} name={name}>
            <Scene index={i} of={CLAUDE_SCENES.length} length={length} />
          </Series.Sequence>
        ))}
        <Series.Sequence durationInFrames={WALL} name="Everything else">
          <Wall />
        </Series.Sequence>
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

function Statement({ text, length, size = 132, delay = 0 }: { text: string; length: number; size?: number; delay?: number }) {
  return (
    <FadeOut length={length} frames={6}>
      <AbsoluteFill style={centered}>
        <Words text={text} delay={delay} style={{ ...headline(size), justifyContent: "center" }} />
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

function Name() {
  return (
    <FadeOut length={LOGO}>
      <AbsoluteFill style={{ ...centered, gap: 30 }}>
        <Wordmark size={150} />
        <Words text="A pro market terminal on your own PC. Claude can use it too." delay={18} stagger={2} style={{ fontSize: 46, fontWeight: 500, justifyContent: "center" }} />
        <Rise delay={38}>
          <span style={{ ...label, color: COLORS.amber }}>Free data · MCP server · Open source</span>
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

/** One feature: its command, headline and line beside a window of it. `index` of `of` places it in its chapter. */
function FeatureScene({ feature, index, of, length = FEATURE }: { feature: Feature; index: number; of: number; length?: number }) {
  return (
    <Split code={feature.code} title={feature.title} line={feature.line} index={index} of={of} length={length}>
      {(side, t) => (
        // Turned toward the text.
        <AppWindow
          clip={feature.clip}
          width={1060}
          length={length}
          zoom={feature.zoom}
          trim={feature.trim}
          style={{ opacity: t, transform: `translateX(${side * (1 - t) * 300}px) rotateY(${-side * (8 + 22 * (1 - t))}deg)` }}
        />
      )}
    </Split>
  );
}

/** The functions without a scene of their own, as a wall of tiles that come in one after another. */
function Wall() {
  const columns = 3;
  return (
    <FadeOut length={WALL} frames={10}>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 56 }}>
        <Words text="And *everything* *else,* one command away." style={{ ...headline(64), justifyContent: "center" }} />
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 480px)`, gap: 24, marginTop: 40 }}>
          {MORE.map((each, i) => (
            // Diagonal by diagonal, from the top left.
            <Tile key={each.clip} clip={each.clip} code={each.code} title={each.title} width={480} length={WALL} delay={8 + 4 * ((i % columns) + Math.floor(i / columns))} />
          ))}
        </div>
      </AbsoluteFill>
    </FadeOut>
  );
}

/** A number counting up to `value` from `delay` frames, over a label. */
function Stat({ value, label: text, delay }: { value: number; label: string; delay: number }) {
  const frame = useCurrentFrame();
  const shown = Math.round(value * interpolate(frame, [delay, delay + 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }));
  return (
    <Rise delay={delay}>
      <div style={{ textAlign: "center" }}>
        <div style={{ ...headline(84), color: COLORS.amber }}>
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
          <Stat value={24} label="functions" delay={40} />
          <Stat value={6} label="tools for Claude" delay={48} />
          <Stat value={8} label="free data sources" delay={56} />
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
        <span style={{ ...label, fontSize: 20, color: COLORS.muted }}>Next.js · TypeScript · MCP · Claude Code</span>
      </Rise>
    </AbsoluteFill>
  );
}
