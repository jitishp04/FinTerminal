import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

/** The app's Dark look, from src/app/globals.css. */
export const COLORS = {
  background: "#0f1215",
  panel: "#171b20",
  border: "#272d34",
  raised: "#1d2228",
  /** Around a window, to stand out from the background, which is the app's own. */
  edge: "#454f5a",
  foreground: "#edf0f3",
  muted: "#9aa4af",
  accent: "#7db2ff",
  bad: "#ff7a70",
};

/** Headlines in Inter; JetBrains Mono for labels and what's typed. */
export const SANS = loadInter("normal", { weights: ["500", "700", "800"], subsets: ["latin"] }).fontFamily;
export const MONO = loadMono("normal", { weights: ["400", "600"], subsets: ["latin"] }).fontFamily;
