import { useId } from "react";

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** The value in words, beside the label and for a screen reader. */
  text: string;
  onChange: (value: number) => void;
}

/** A value you drag, or move with the arrow keys, with what it means beside its name. */
export function Slider({ label, value, min, max, step, text, onChange }: SliderProps) {
  const id = useId();
  const filled = (100 * (value - min)) / (max - min);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id}>{label}</label>
        <span aria-hidden>{text}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ backgroundImage: `linear-gradient(to right, var(--foreground) ${filled}%, var(--border) ${filled}%)` }}
        className={`h-5 w-full cursor-pointer appearance-none rounded-full bg-transparent bg-[length:100%_3px] bg-center bg-no-repeat outline-none focus-visible:outline focus-visible:outline-accent [&::-webkit-slider-thumb]:appearance-none [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-foreground [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground`}
      />
    </div>
  );
}
