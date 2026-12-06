import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, OffthreadVideo, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, MONO } from "./theme";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** 0 at `delay` frames rising to 1, settling without bounce. */
export function useRise(delay = 0, damping = 200) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping } });
}

/** Black, with a faint grid drifting upward and a slow amber glow. */
export function Backdrop() {
  const frame = useCurrentFrame();
  const glow = 50 + 18 * Math.sin(frame / 80);
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.background }}>
      <AbsoluteFill
        style={{
          backgroundImage: "linear-gradient(#ffffff0b 1px, transparent 1px), linear-gradient(90deg, #ffffff0b 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          backgroundPosition: `0 ${-frame * 0.6}px`,
          maskImage: "radial-gradient(ellipse at center, black 25%, transparent 75%)",
        }}
      />
      <AbsoluteFill style={{ background: `radial-gradient(circle at ${glow}% 65%, #ffa02824, transparent 55%)` }} />
    </AbsoluteFill>
  );
}

/** Its children, faded out over the last `frames` frames of a scene `length` frames long. */
export function FadeOut({ length, frames = 8, children }: { length: number; frames?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [length - frames, length], [1, 0], CLAMP);
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}

/** Text that comes in a word at a time, each rising into place. A word written *like this* is amber. */
export function Words({ text, delay = 0, stagger = 3, style }: { text: string; delay?: number; stagger?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: "0.27em", ...style }}>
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
              filter: `blur(${(1 - t) * 10}px)`,
              color: marked ? COLORS.amber : undefined,
            }}
          >
            {marked ? word.replaceAll("*", "") : word}
          </span>
        );
      })}
    </div>
  );
}

/** A clip as a small tile labelled with its command and name, rising in at `delay` frames and drifting closer. */
export function Tile({ clip, code, title, width, length, delay }: { clip: string; code: string; title: string; width: number; length: number; delay: number }) {
  const frame = useCurrentFrame();
  const t = useRise(delay);
  // Close on the top left, where a panel's content starts; full size, most of a tile would be empty.
  const drift = interpolate(frame, [0, length], [1.5, 1.65], CLAMP);
  return (
    <div
      style={{
        position: "relative",
        width,
        height: (width * 9) / 16,
        borderRadius: 10,
        overflow: "hidden",
        border: `1px solid ${COLORS.border}`,
        boxShadow: "0 20px 50px #000000cc",
        opacity: t,
        transform: `scale(${0.85 + 0.15 * t})`,
      }}
    >
      <OffthreadVideo src={staticFile(`clips/${clip}.mp4`)} muted style={{ width: "100%", height: "100%", transform: `scale(${drift})`, transformOrigin: "0 0" }} />
      <div
        style={{
          position: "absolute",
          left: 12,
          bottom: 12,
          display: "flex",
          alignItems: "baseline",
          gap: 10,
          padding: "6px 12px",
          borderRadius: 6,
          border: "1px solid #ffa02855",
          backgroundColor: "#000000d9",
          fontSize: 20,
          fontWeight: 600,
        }}
      >
        <span style={{ fontFamily: MONO, color: COLORS.amber }}>{code}</span>
        <span>{title}</span>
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
    <div
      style={{
        width,
        borderRadius: 14,
        overflow: "hidden",
        border: `1px solid ${COLORS.border}`,
        backgroundColor: COLORS.panel,
        boxShadow: "0 50px 120px #000000d9, 0 0 100px #ffa0282e",
        ...style,
      }}
    >
      <div style={{ height: 40, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", borderBottom: `1px solid ${COLORS.border}` }}>
        {[0, 1, 2].map((dot) => (
          <span key={dot} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: "#333" }} />
        ))}
        <span style={{ margin: "0 auto", padding: "3px 80px", borderRadius: 6, backgroundColor: "#151515", color: COLORS.muted, fontFamily: MONO, fontSize: 15 }}>
          localhost:3000
        </span>
      </div>
      <div style={{ width, height: (width * 9) / 16, overflow: "hidden" }}>
        <OffthreadVideo
          src={staticFile(`clips/${clip}.mp4`)}
          muted
          trimBefore={trim}
          style={{ width: "100%", height: "100%", transform: `scale(${scale})`, transformOrigin: `${zoom.x * 100}% ${zoom.y * 100}%` }}
        />
      </div>
    </div>
  );
}
