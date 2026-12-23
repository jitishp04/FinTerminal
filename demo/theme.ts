import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";

/** The app's Dark look, from src/app/globals.css: neutral, with colour only for what needs a look. */
export const COLORS = {
  background: "#101010",
  panel: "#181818",
  border: "#2e2e2c",
  raised: "#282826",
  /** Around a window, to stand out from the background, which is the app's own. */
  edge: "#454440",
  foreground: "#efeeea",
  muted: "#9c9a93",
  accent: "#ffffff",
  warn: "#e9b44c",
};

/** The app's font, and its monospaced sister for what's typed. */
export const SANS = loadGeist("normal", { weights: ["400", "500"], subsets: ["latin"] }).fontFamily;
export const MONO = loadGeistMono("normal", { weights: ["400", "500"], subsets: ["latin"] }).fontFamily;
