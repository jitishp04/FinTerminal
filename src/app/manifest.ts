import type { MetadataRoute } from "next";

/** What lets a browser install FinTerminal: its own window, in the taskbar. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FinTerminal",
    short_name: "FinTerminal",
    description: "Your portfolio, stocks and markets",
    start_url: "/",
    // A window of its own that keeps Back and Reload, as pages have no button for either.
    display: "minimal-ui",
    // The dark look's background, until the page says which look is in use (components/AppWindow.tsx).
    background_color: "#101010",
    theme_color: "#101010",
    icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png" })),
  };
}
