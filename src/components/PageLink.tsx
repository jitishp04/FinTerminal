"use client";

import type { ComponentProps } from "react";
import type { Command } from "@/lib/commands";
import { pathOf } from "@/lib/pages";
import { go } from "./navigate";

type LinkProps = Omit<ComponentProps<"a">, "href" | "onClick">;

/** A link inside FinTerminal. A plain click calls `onOpen`; with Ctrl, Shift or the middle button the browser opens a new tab or window, as with any link. */
export function PageLink({ href, onOpen = () => go(href), ...props }: LinkProps & { href: string; onOpen?: () => void }) {
  return (
    <a
      {...props}
      href={href}
      onClick={(e) => {
        // The table row around it opens the same thing.
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen();
      }}
    />
  );
}

/** A link to what a command opens. A plain click opens it wherever `onOpen` does: this page, or this panel. */
export function CommandLink({ command, onOpen, ...props }: LinkProps & { command: Command; onOpen: (command: Command) => void }) {
  return <PageLink {...props} href={pathOf(command)} onOpen={() => onOpen(command)} />;
}
