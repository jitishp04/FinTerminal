import { createLocalStore } from "./localStore";

/** The app's colours, dark or light. Each one's values are in globals.css. */
export const LOOKS = [
  { id: "dark", title: "Dark" },
  { id: "light", title: "Light" },
] as const;

export type Look = (typeof LOOKS)[number]["id"];

const KEY = "finterminal.look.v1";
const IDS = LOOKS.map(({ id }) => id);

/** The browser's question for whether Windows is set to light. */
export const LIGHT = "(prefers-color-scheme: light)";

/** What's saved for the look Windows is set to, whichever that is. */
export const AS_WINDOWS = "";

/** The look you chose, saved in the browser. */
export const { subscribe: subscribeLook, getSnapshot: getSavedLook, getServerSnapshot: getServerLook, save: saveLook } = createLocalStore(KEY);

/** The look to show: the saved one, or Dark when none is saved or it no longer exists. */
export const pickLook = (saved: string | null, light: boolean): Look => IDS.find((id) => id === saved) ?? (saved === AS_WINDOWS && light ? "light" : "dark");

/** Sets the look while the page is still being read, before anything is drawn, so it never flashes another one. */
export const LOOK_SCRIPT = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(KEY)})}catch(e){}document.documentElement.dataset.look=s==="light"||s===${JSON.stringify(AS_WINDOWS)}&&matchMedia(${JSON.stringify(LIGHT)}).matches?"light":"dark"})()`;
