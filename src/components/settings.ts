"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getSavedFrame, getServerFrame, type LayoutId, pickLayout, saveFrame, subscribeFrame, WIDE } from "@/lib/layouts";
import { AS_WINDOWS, getSavedLook, getServerLook, LIGHT, type Look, pickLook, saveLook, subscribeLook } from "@/lib/looks";

// The look and the layout in use are marked on the page's <html> tag: by the script in its head the first time, and
// by `show` after that. Everything reads them from there, so there's one answer.

function show() {
  const { dataset } = document.documentElement;
  dataset.look = pickLook(getSavedLook(), matchMedia(LIGHT).matches);
  dataset.layout = pickLayout(getSavedFrame(), matchMedia(WIDE).matches);
}

/** Changes the look at once, and keeps it. */
export function chooseLook(look: Look | typeof AS_WINDOWS) {
  saveLook(look);
  show();
}

/** Changes the layout at once, and keeps it. */
export function chooseLayout(layout: LayoutId) {
  saveFrame(layout);
  show();
}

/** The look you chose, or that it's as Windows. */
export function useChosenLook(): Look | typeof AS_WINDOWS {
  const saved = useSyncExternalStore(subscribeLook, getSavedLook, getServerLook);
  return saved === AS_WINDOWS ? AS_WINDOWS : pickLook(saved, false);
}

/** The layout you chose, which a narrow window may not show. */
export const useChosenLayout = () => pickLayout(useSyncExternalStore(subscribeFrame, getSavedFrame, getServerFrame), true);

/** Keeps up with Windows changing between dark and light, and with the window's width. */
export function useWindowChanges() {
  useEffect(() => {
    const questions = [matchMedia(LIGHT), matchMedia(WIDE)];
    for (const question of questions) question.addEventListener("change", show);
    return () => questions.forEach((question) => question.removeEventListener("change", show));
  }, []);
}

function watchPage(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["data-look", "data-layout"] });
  return () => observer.disconnect();
}

/** The look on the page now. */
export const useLook = () => useSyncExternalStore(watchPage, () => document.documentElement.dataset.look, () => undefined);

/** The layout on the page now. The server can't know it, and draws Pages. */
export const useLayout = () => useSyncExternalStore(watchPage, () => document.documentElement.dataset.layout as LayoutId, () => "pages" as const);
