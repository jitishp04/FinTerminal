"use client";

import { Component, type ReactNode } from "react";

interface PanelBoundaryProps {
  /** What the page or panel shows: opening something else clears the crash. */
  command: string;
  children: ReactNode;
}

/** Keeps a crash inside its page or panel, so the rest carries on. */
export class PanelBoundary extends Component<PanelBoundaryProps, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidUpdate({ command }: PanelBoundaryProps) {
    if (this.state.crashed && command !== this.props.command) this.setState({ crashed: false });
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <p role="alert" className="text-down">
        Something went wrong here. Open something else, or reload the page.
      </p>
    );
  }
}
