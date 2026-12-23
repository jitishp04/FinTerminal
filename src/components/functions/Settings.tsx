"use client";

import type { ReactNode } from "react";
import { type LayoutId, LAYOUTS } from "@/lib/layouts";
import { type Look, LOOKS } from "@/lib/looks";
import { chooseLayout, chooseLook, useChosenLayout, useChosenLook, useLayout } from "../settings";

/** The layout and the look. A click changes the app at once. */
export function Settings() {
  const layout = useChosenLayout();
  // On a phone it can be another than the one chosen.
  const shown = useLayout();
  const look = useChosenLook();
  return (
    <div className="@container flex flex-col gap-6">
      <Choices legend="Layout">
        {LAYOUTS.map(({ id, title, description }) => (
          <Choice key={id} name="layout" title={title} checked={id === layout} onChoose={() => chooseLayout(id)} picture={<Picture layout={id} />}>
            {description}
            {id !== "pages" && <span className="md:hidden"> It needs a wider window than this one, so you see Pages here.</span>}
          </Choice>
        ))}
      </Choices>
      <Choices legend="Look">
        <Choice
          name="look"
          title="As Windows"
          checked={look === ""}
          onChoose={() => chooseLook("")}
          picture={
            <>
              <Picture layout={shown} look="light" />
              <div className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">
                <Picture layout={shown} look="dark" />
              </div>
            </>
          }
        >
          Dark or Light, whichever Windows is set to.
        </Choice>
        {LOOKS.map(({ id, title }) => (
          <Choice key={id} name="look" title={title} checked={id === look} onChoose={() => chooseLook(id)} picture={<Picture layout={shown} look={id} />} />
        ))}
      </Choices>
      <p className="text-xs text-muted">Any layout goes with any look. Both are kept in this browser.</p>
    </div>
  );
}

function Choices({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 @xl:grid-cols-[repeat(auto-fill,12rem)]">{children}</div>
    </fieldset>
  );
}

interface ChoiceProps {
  name: string;
  title: string;
  checked: boolean;
  onChoose: () => void;
  picture: ReactNode;
  children?: ReactNode;
}

function Choice({ name, title, checked, onChoose, picture, children }: ChoiceProps) {
  return (
    <label className="flex cursor-pointer flex-col">
      <input type="radio" name={name} checked={checked} onChange={onChoose} className="peer sr-only" />
      <span
        aria-hidden
        className="relative aspect-[8/5] overflow-hidden rounded-sm border border-border outline-offset-2 outline-accent peer-checked:outline-2 peer-focus-visible:outline-3 hover:border-muted"
      >
        {picture}
      </span>
      <span className="mt-2 peer-checked:font-semibold">{title}</span>
      {children && <span className="text-xs text-muted">{children}</span>}
    </label>
  );
}

/** A layout in miniature, in a look's colours, or in those of the page it's on. */
function Picture({ layout, look }: { layout: LayoutId; look?: Look }) {
  return (
    <span data-look={look} className="absolute inset-0 flex bg-background">
      {layout === "pages" ? (
        <>
          <span className="flex w-1/4 flex-col gap-1 border-r border-border bg-panel p-1.5">
            <Bar className="w-full bg-foreground" />
            <span className="-mx-0.5 rounded-xs bg-selected p-0.5">
              <Bar className="w-3/4 bg-on-selected" />
            </span>
            <Bar className="w-3/4 bg-muted" />
            <Bar className="w-1/2 bg-muted" />
            <Bar className="w-2/3 bg-muted" />
          </span>
          <span className="flex flex-1 flex-col gap-1.5 p-2">
            <Bar className="w-1/3 bg-foreground" />
            <Line />
            <Row up />
            <Row />
          </span>
        </>
      ) : layout === "list" ? (
        <span className="flex flex-1 flex-col">
          <span className="flex gap-1.5 border-b border-border bg-panel p-1.5">
            <Bar className="w-1/6 bg-foreground" />
            <Bar className="w-1/8 bg-muted" />
            <Bar className="w-1/8 bg-muted" />
            <Bar className="w-1/8 bg-muted" />
          </span>
          <span className="flex flex-1">
            <span className="flex w-1/3 flex-col gap-1 border-r border-border p-1.5">
              <Row up />
              <span className="-mx-0.5 rounded-xs bg-selected p-0.5">
                <Row />
              </span>
              <Row up />
              <Row up />
              <Row />
              <Row up />
            </span>
            <span className="flex flex-1 flex-col gap-1.5 p-2">
              <Bar className="w-1/3 bg-foreground" />
              <Line />
            </span>
          </span>
        </span>
      ) : (
        <span className="flex flex-1 flex-col">
          <span className="border-b border-border bg-panel p-1.5">
            <Bar className="w-1/3 bg-muted" />
          </span>
          <span className="grid flex-1 grid-cols-[2fr_1.5fr_1.5fr] grid-rows-2 gap-px bg-border">
            <span className="row-span-2 flex flex-col gap-1 bg-background p-1.5 outline outline-accent">
              <Row up />
              <Row />
              <Row up />
              <Row up />
              <Row />
            </span>
            <span className="col-span-2 flex bg-background p-1.5">
              <Line />
            </span>
            <span className="flex flex-col justify-center gap-1 bg-background p-1.5">
              <Row up />
              <Row />
            </span>
            <span className="flex flex-col justify-center gap-1 bg-background p-1.5">
              <Row />
              <Row up />
            </span>
          </span>
        </span>
      )}
    </span>
  );
}

const Bar = ({ className }: { className: string }) => <span className={`block h-0.75 rounded-full ${className}`} />;

/** A table's row: a name, and a move up or down. */
const Row = ({ up }: { up?: boolean }) => (
  <span className="flex justify-between">
    <Bar className="w-1/3 bg-muted" />
    <Bar className={`w-1/5 ${up ? "bg-up" : "bg-down"}`} />
  </span>
);

const Line = () => (
  <svg viewBox="0 0 60 20" preserveAspectRatio="none" className="min-h-0 w-full flex-1">
    <path d="M0 16 10 12 18 15 30 7 40 10 60 2" fill="none" stroke="var(--link)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
  </svg>
);
