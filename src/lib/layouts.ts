import { createLocalStore } from "./localStore";

/** How the window is laid out. Any of them goes with any look. */
export const LAYOUTS = [
  { id: "pages", title: "Pages", description: "A menu on the left, and one page at a time." },
  { id: "list", title: "List and detail", description: "Your stocks always on the left, and the menu on top. It starts on your largest holding." },
  { id: "desk", title: "Desk", description: "Several screens at once, as tiles you size and place. Keep a desk for each job." },
] as const;

export type LayoutId = (typeof LAYOUTS)[number]["id"];

const KEY = "finterminal.frame.v1";
const IDS = LAYOUTS.map(({ id }) => id);

/** The browser's question for whether the window has room for more than one thing side by side: Tailwind's `md`. */
export const WIDE = "(min-width: 48rem)";

/** The layout you chose, saved in the browser. */
export const { subscribe: subscribeFrame, getSnapshot: getSavedFrame, getServerSnapshot: getServerFrame, save: saveFrame } = createLocalStore(KEY);

/** The layout to show: the saved one, or Pages when none is saved, it no longer exists, or the window is as narrow as a phone's. */
export const pickLayout = (saved: string | null, wide: boolean): LayoutId => (wide && IDS.find((id) => id === saved)) || "pages";

/** Marks the page with the layout while it's still being read, so the server's Pages can stay hidden until another is drawn. */
export const LAYOUT_SCRIPT = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(KEY)})}catch(e){}document.documentElement.dataset.layout=matchMedia(${JSON.stringify(WIDE)}).matches&&${JSON.stringify(IDS)}.indexOf(s)>=0?s:"pages"})()`;
