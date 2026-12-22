import { useState } from "react";
import { formatPercent } from "@/lib/format";
import { Redrawn } from "./Redrawn";
import { LINE_LOOKS, ReturnChart, type ReturnLine } from "./ReturnChart";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDay = (date: string) => day.format(new Date(date));

/** Returns over the same dates as lines, and above them what each came to on the last, or on the one under the pointer. `className` has the chart's height. */
export function Returns({ dates, lines, base, className }: { dates: string[]; lines: ReturnLine[]; base: string; className: string }) {
  const [hovered, setHovered] = useState<number>();
  const last = dates.length - 1;
  const at = Math.min(hovered ?? last, last);
  return (
    <>
      <p className="text-xs text-muted">
        {formatDay(dates[0])} to {formatDay(dates[at])}, in {base}
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {lines.map(({ name: line, returns }, i) => (
          <li key={line} className="flex items-center gap-1.5">
            <span aria-hidden className="w-4 border-t-2" style={{ borderColor: `var(${LINE_LOOKS[i].color})`, borderStyle: LINE_LOOKS[i].dashed ? "dashed" : "solid" }} />
            {line} <span className="font-semibold">{formatPercent(100 * returns[at])}</span>
          </li>
        ))}
      </ul>
      <div className={`relative ${className}`}>
        <Redrawn>
          <ReturnChart dates={dates} lines={lines} label={`Return since ${formatDay(dates[0])}: ${lines.map(({ name: line, returns }) => `${line} ${formatPercent(100 * returns[last])}`).join(", ")}`} onHover={setHovered} />
        </Redrawn>
      </div>
    </>
  );
}
