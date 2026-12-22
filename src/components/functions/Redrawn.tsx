"use client";

import { Fragment, type ReactNode } from "react";
import { useLook } from "../settings";

/** Draws its chart again when the look changes: a chart's canvas reads the colours only once. */
export function Redrawn({ children }: { children: ReactNode }) {
  return <Fragment key={useLook()}>{children}</Fragment>;
}
