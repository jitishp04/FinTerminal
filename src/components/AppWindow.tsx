import { useEffect, useSyncExternalStore } from "react";
import { useLook } from "./settings";

/** The browser's question for whether this is the installed app's window, by the manifest's `display`. */
const INSTALLED = "(display-mode: minimal-ui)";

function subscribeInstalled(listener: () => void) {
  const question = matchMedia(INSTALLED);
  question.addEventListener("change", listener);
  return () => question.removeEventListener("change", listener);
}

/** Names the tab. In the installed app's window, Chrome puts the app's name before the title itself. */
export function Title({ children }: { children: string }) {
  const installed = useSyncExternalStore(subscribeInstalled, () => matchMedia(INSTALLED).matches, () => false);
  return <title>{installed ? children : `${children} · FinTerminal`}</title>;
}

/** Gives the installed app's title bar the background of the look in use. */
export function useTitleBarColor() {
  const look = useLook();
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.append(meta);
    }
    meta.content = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
  }, [look]);
}
