"use client";

import { type RefObject, useLayoutEffect } from "react";

/** How far down each page was scrolled when it was left. */
const places = new Map<string, number>();

/** Shows the page at `path`, from its top. Next.js keeps `usePathname` in step, so nothing is loaded again. */
export function go(path: string) {
  if (path === window.location.pathname) return;
  places.delete(path);
  window.history.pushState(null, "", path);
}

/** Shows the page at `path` in this one's place: Back goes to the one before it. */
export function goInstead(path: string) {
  window.history.replaceState(null, "", path);
}

/** Puts a page back where it was after Back or Forward. One opened with `go` starts at its top. */
export function useScroll(ref: RefObject<HTMLElement | null>, path: string) {
  useLayoutEffect(() => {
    const element = ref.current!;
    element.scrollTop = places.get(path) ?? 0;
    // A page on its way out can still scroll, when its place is already saved.
    const onScroll = () => {
      if (window.location.pathname === path) places.set(path, element.scrollTop);
    };
    element.addEventListener("scroll", onScroll);
    return () => element.removeEventListener("scroll", onScroll);
  }, [ref, path]);
}
