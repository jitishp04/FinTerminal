import { createLocalStore } from "./localStore";

/** The colours, typeface and spacing of the app. Each one's values are in globals.css. */
export const LOOKS = [
  { id: "dark", title: "Dark" },
  { id: "light", title: "Light" },
  { id: "blue", title: "White and blue" },
  { id: "orange", title: "Black and orange" },
] as const;

export type Look = (typeof LOOKS)[number]["id"];

const KEY = "finterminal.look.v1";
const IDS = LOOKS.map(({ id }) => id);

/** The browser's question for whether Windows is set to light. */
export const LIGHT = "(prefers-color-scheme: light)";

/** The look you chose, saved in the browser. Nothing saved means as Windows. */
export const { subscribe: subscribeLook, getSnapshot: getSavedLook, getServerSnapshot: getServerLook, save: saveLook } = createLocalStore(KEY);

/** The look to show: the saved one, or Windows' when none is saved or it no longer exists. */
export const pickLook = (saved: string | null, light: boolean): Look => IDS.find((id) => id === saved) ?? (light ? "light" : "dark");

/** Sets the look while the page is still being read, before anything is drawn, so it never flashes another one. */
export const LOOK_SCRIPT = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(KEY)})}catch(e){}document.documentElement.dataset.look=${JSON.stringify(IDS)}.indexOf(s)<0?matchMedia(${JSON.stringify(LIGHT)}).matches?"light":"dark":s})()`;
