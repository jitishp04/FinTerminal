import { type ReactNode, useId } from "react";
import { PanelBoundary } from "../PanelBoundary";

interface PartProps {
  title: string;
  /** What the page shows, for the crash to clear with. */
  command: string;
  className?: string;
  /** On the right of the title. */
  more?: ReactNode;
  children: ReactNode;
}

/** A titled part of the page. A crash in it stays in it. */
export function Part({ title, command, className = "", more, children }: PartProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {more}
      </div>
      <PanelBoundary command={command}>{children}</PanelBoundary>
    </section>
  );
}
