"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getSavedLook, getServerLook, LIGHT, pickLook, saveLook, subscribeLook } from "@/lib/looks";

/** Puts the look on the page. The first time, the script in the page's head has done it. */
function showLook() {
  document.documentElement.dataset.look = pickLook(getSavedLook(), matchMedia(LIGHT).matches);
}

/** Changes the look at once, and keeps it. "" follows Windows. */
export function chooseLook(look: string) {
  saveLook(look);
  showLook();
}

/** The look you chose, or "" for as Windows. */
export const useChosenLook = () => useSyncExternalStore(subscribeLook, getSavedLook, getServerLook) ?? "";

/** Keeps up with Windows changing between dark and light. */
export function useWindowsLook() {
  useEffect(() => {
    const light = matchMedia(LIGHT);
    light.addEventListener("change", showLook);
    return () => light.removeEventListener("change", showLook);
  }, []);
}

function watchPage(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["data-look"] });
  return () => observer.disconnect();
}

/** The look on the page now. */
export const useLook = () => useSyncExternalStore(watchPage, () => document.documentElement.dataset.look, () => undefined);
