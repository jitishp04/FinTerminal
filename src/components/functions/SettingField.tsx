import { useId } from "react";
import type { Setting } from "@/lib/playground";
import { Slider } from "./Slider";

interface SettingFieldProps {
  setting: Setting;
  value: number;
  onChange: (value: number) => void;
}

/** One of an algorithm's settings: a slider, a switch, or two choices with a slider for the second. */
export function SettingField({ setting, value, onChange }: SettingFieldProps) {
  const { label, min, max, step, show, isSwitch, optional } = setting;
  if (isSwitch) return <Switch label={label} on={value === 1} onChange={(on) => onChange(on ? 1 : 0)} />;
  const slider = <Slider label={label} min={min} max={max} step={step} value={value} text={show(value)} onChange={onChange} />;
  if (!optional) return slider;
  return (
    <div className="flex flex-col gap-2">
      <Choice about={optional.about} options={[optional.out, optional.in]} chosen={value === 0 ? 0 : 1} onChoose={(i) => onChange(i === 0 ? 0 : optional.from)} />
      {value !== 0 && slider}
    </div>
  );
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      {label}
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
        className="relative h-4.5 w-8 shrink-0 cursor-pointer appearance-none rounded-full border border-muted outline-accent transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-3 before:rounded-full before:bg-muted before:transition-transform checked:border-foreground checked:bg-foreground checked:before:translate-x-3.5 checked:before:bg-background focus-visible:outline focus-visible:outline-offset-2 motion-reduce:transition-none motion-reduce:before:transition-none"
      />
    </label>
  );
}

interface ChoiceProps {
  about: string;
  /** What it's about is only read out. */
  untitled?: boolean;
  options: string[];
  chosen: number;
  onChoose: (i: number) => void;
}

/** One of two, side by side. */
export function Choice({ about, untitled, options, chosen, onChoose }: ChoiceProps) {
  // Its own on a desk with two of these, where a shared name would let only one be chosen.
  const name = useId();
  return (
    <fieldset>
      <legend className={untitled ? "sr-only" : "mb-1"}>{about}</legend>
      <div className="grid grid-cols-2 rounded-sm border border-border text-center text-xs">
        {options.map((option, i) => (
          <label
            key={option}
            className="flex cursor-pointer items-center justify-center rounded-xs px-1 py-1 text-muted outline-accent hover:text-foreground has-checked:bg-selected has-checked:text-on-selected has-focus-visible:outline"
          >
            <input type="radio" name={name} checked={i === chosen} onChange={() => onChoose(i)} className="sr-only" />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
