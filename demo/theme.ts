import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

/** The terminal's palette, from src/app/globals.css. */
export const COLORS = {
  background: "#000000",
  panel: "#0a0a0a",
  border: "#2a2a2a",
  foreground: "#e6e6e6",
  muted: "#8c8c8c",
  amber: "#ffa028",
};

/** Headlines in Inter; the terminal's own JetBrains Mono for its name and labels. */
export const SANS = loadInter("normal", { weights: ["500", "700", "800"], subsets: ["latin"] }).fontFamily;
export const MONO = loadMono("normal", { weights: ["400", "600"], subsets: ["latin"] }).fontFamily;
