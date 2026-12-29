import type { ReactNode } from "react";

/** A toolbar button that stays lit while its option is on. */
export function Toggle({ pressed, title, onClick, children }: { pressed: boolean; title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      className={`flex shrink-0 items-center rounded-sm px-1.5 py-0.5 whitespace-nowrap focus-visible:outline focus-visible:outline-accent ${pressed ? "bg-selected text-on-selected" : "text-muted hover:bg-hover hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}
