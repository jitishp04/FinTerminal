import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import {
  AbsoluteFill,
  cancelRender,
  continueRender,
  delayRender,
  Easing,
  interpolate,
  OffthreadVideo,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { COLORS } from "./theme";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** 0 at `delay` frames rising to 1, settling without bounce. */
export function useRise(delay = 0) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 200 } });
}

export const headline = (size: number): CSSProperties => ({ fontSize: size, fontWeight: 500, letterSpacing: "-0.035em", lineHeight: 1.08 });
export const label: CSSProperties = { fontSize: 26, color: COLORS.muted };

/** Its children rising and fading in, from `delay` frames. */
export function Rise({ delay = 0, children }: { delay?: number; children: ReactNode }) {
  const t = useRise(delay);
  return <div style={{ opacity: t, transform: `translateY(${(1 - t) * 24}px)` }}>{children}</div>;
}

/** JSON that `npm run demo` recorded beside the clips, such as Claude's answer; null until it loads. */
export function useRecorded<T>(name: string): T | null {
  const [data, setData] = useState<T | null>(null);
  const [handle] = useState(() => delayRender(`Loading clips/${name}`));
  useEffect(() => {
    fetch(staticFile(`clips/${name}`))
      .then((response) => response.json())
      .then((json: T) => {
        setData(json);
        continueRender(handle);
      })
      .catch((error) => cancelRender(error));
  }, [handle, name]);
  return data;
}

/**
 * A scene of one thing: its badge, headline and line beside a visual, which `children` draws for the side it's on (1 on
 * the right) as it comes in (`t` from 0 to 1). `index` of `of` places it in its chapter and picks the side.
 */
export function Split({
  code,
  title,
  line,
  index,
  of,
  length,
  children,
}: {
  code: string;
  title: string;
  line: string;
  index: number;
  of: number;
  length: number;
  children: (side: 1 | -1, t: number) => ReactNode;
}) {
  const t = useRise(0);
  // The visual alternates sides.
  const side = index % 2 === 0 ? 1 : -1;
  return (
    <FadeOut length={length} frames={10}>
      <AbsoluteFill style={{ flexDirection: side === 1 ? "row" : "row-reverse", alignItems: "center", padding: "0 100px", gap: 60 }}>
        <div style={{ width: 540, flexShrink: 0 }}>
          <Rise>
            <span style={label}>{code}</span>
          </Rise>
          <Words text={title} delay={4} style={{ ...headline(70), marginTop: 18 }} />
          <Words text={line} delay={12} stagger={1} style={{ fontSize: 30, lineHeight: 1.35, color: COLORS.muted, marginTop: 22 }} />
        </div>
        {children(side, t)}
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 48 }}>
        <div style={{ display: "flex", gap: 10 }}>
          {Array.from({ length: of }, (_, i) => (
            <span key={i} style={{ width: 36, height: 2, backgroundColor: i === index ? COLORS.accent : COLORS.border }} />
          ))}
        </div>
      </AbsoluteFill>
    </FadeOut>
  );
}

/** A window with three dots and `title` in its bar, `width` wide and 16:9 inside. */
export function Window({ title, width, style, children }: { title: string; width: number; style?: CSSProperties; children: ReactNode }) {
  return (
    <div
      style={{
        width,
        flexShrink: 0,
        borderRadius: 10,
        overflow: "hidden",
        border: `1px solid ${COLORS.edge}`,
        backgroundColor: COLORS.background,
        ...style,
      }}
    >
      <div style={{ height: 40, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", backgroundColor: COLORS.panel, borderBottom: `1px solid ${COLORS.border}` }}>
        {[0, 1, 2].map((dot) => (
          <span key={dot} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: COLORS.border }} />
        ))}
        {/* As wide as the dots, so the title is in the middle. */}
        <span style={{ margin: "0 auto", paddingRight: 52, color: COLORS.muted, fontSize: 16 }}>{title}</span>
      </div>
      <div style={{ width, height: (width * 9) / 16, overflow: "hidden", position: "relative" }}>{children}</div>
    </div>
  );
}

/** Its children, faded out over the last `frames` frames of a scene `length` frames long. */
export function FadeOut({ length, frames = 8, children }: { length: number; frames?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [length - frames, length], [1, 0], CLAMP);
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}

/** Text that comes in a word at a time, each rising into place. With words written *like this*, those are white and the rest is muted. */
export function Words({ text, delay = 0, stagger = 3, style }: { text: string; delay?: number; stagger?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: "0.27em", color: text.includes("*") ? COLORS.muted : undefined, ...style }}>
      {text.split(" ").map((word, i) => {
        const t = spring({ frame: frame - delay - i * stagger, fps, config: { damping: 200 } });
        const marked = word.startsWith("*");
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: t,
              transform: `translateY(${(1 - t) * 0.5}em)`,
              color: marked ? COLORS.accent : undefined,
            }}
          >
            {marked ? word.replaceAll("*", "") : word}
          </span>
        );
      })}
    </div>
  );
}

/**
 * A clip as a small tile labelled with its name, rising in at `delay` frames and drifting closer: from one `zoom` to the
 * other, about its top left, where a page's names are.
 */
export function Tile({ clip, title, width, length, delay, zoom }: { clip: string; title: string; width: number; length: number; delay: number; zoom: [number, number] }) {
  const frame = useCurrentFrame();
  const t = useRise(delay);
  const drift = interpolate(frame, [0, length], zoom, CLAMP);
  return (
    <div
      style={{
        position: "relative",
        width,
        height: (width * 9) / 16,
        borderRadius: 8,
        overflow: "hidden",
        border: `1px solid ${COLORS.edge}`,
        opacity: t,
        transform: `translateY(${(1 - t) * 24}px)`,
      }}
    >
      <OffthreadVideo src={staticFile(`clips/${clip}.mp4`)} muted style={{ width: "100%", height: "100%", transform: `scale(${drift})`, transformOrigin: "0 0" }} />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: "8px 14px",
          borderTop: `1px solid ${COLORS.border}`,
          backgroundColor: COLORS.panel,
          fontSize: 20,
          fontWeight: 500,
        }}
      >
        {title}
      </div>
    </div>
  );
}

export interface Zoom {
  /** The clip's scale at the start and end of the scene. */
  from: number;
  to: number;
  /** The point it scales about, as fractions of the clip's width and height. */
  x: number;
  y: number;
  /** When the zoom starts and ends, in frames. By default it takes the whole scene. */
  frames?: [number, number];
}

/** A browser window playing one of the clips shot from the app, zooming toward a point of interest. */
export function AppWindow({
  clip,
  width,
  length,
  zoom,
  trim,
  style,
}: {
  clip: string;
  width: number;
  length: number;
  zoom: Zoom;
  /** Frames of the clip to skip. */
  trim?: number;
  style?: CSSProperties;
}) {
  const frame = useCurrentFrame();
  const [start, end] = zoom.frames ?? [0, length];
  const scale = interpolate(frame, [start, end], [zoom.from, zoom.to], { ...CLAMP, easing: Easing.bezier(0.45, 0, 0.2, 1) });
  return (
    <Window title="localhost:3000" width={width} style={style}>
      <OffthreadVideo
        src={staticFile(`clips/${clip}.mp4`)}
        muted
        trimBefore={trim}
        style={{ width: "100%", height: "100%", transform: `scale(${scale})`, transformOrigin: `${zoom.x * 100}% ${zoom.y * 100}%` }}
      />
    </Window>
  );
}
