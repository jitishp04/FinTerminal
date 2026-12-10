"use client";

import { type MutationState, skipToken, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Command } from "@/lib/commands";
import { fetchApi } from "@/lib/fetchApi";
import { type AskAnswer, type AskCall, MAX_QUESTION } from "@/lib/types";

const EXAMPLES = [
  "Is NVDA above its 40-week line, and what's its DCA zone?",
  "What's KO's DCA zone this month, and why?",
  "Has AAPL beaten the S&P 500 over the last 12 months?",
  "Did following the DCA zones beat plain DCA for MSFT?",
];

/** The panel each tool reads, so a call in an answer opens it. */
const PANEL_OF: Record<string, string> = { thesis_check: "THS", dca_optimizer: "DCA" };

/** Where the last question and answer wait, so going back to ASK from a panel it opened shows them again. */
const LAST = ["ask", "last"];
/** ASK's questions to the model, kept by the query client so one goes on, and shows, if the panel changes meanwhile. */
const ASKING = ["ask"];
/** Loading the model as ASK opens, kept by the query client so opening ASK again soon after doesn't ask again. */
const WARM = ["ask", "warm"];
/** Ollama keeps the model 5 minutes, so opening ASK again after 2 asks again, which keeps it longer. */
const WARM_FOR = 2 * 60_000;

/** Asks the server to load the model. Nothing to show: a question says if Ollama is off. */
const warm = () =>
  fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ warm: true }) }).then(
    () => null,
    () => null,
  );

type Last = { question: string; answer: AskAnswer };

const BUTTON = "rounded-sm px-1 py-0.5 text-left hover:bg-border focus-visible:bg-border focus-visible:outline focus-visible:outline-amber";

/** ASK: a question about a thesis check or a DCA zone, answered by a small model on this PC with those tools. */
export function AskPanel({ onOpen }: { onOpen: (command: Command) => void }) {
  const client = useQueryClient();
  // Loads the model while a question is typed, so the first in a while doesn't wait for it. Not on focus: only opening ASK.
  useQuery({ queryKey: WARM, queryFn: warm, staleTime: WARM_FOR, refetchOnWindowFocus: false });
  // Kept for the session, not the cache's usual 5 minutes, since nothing else holds it.
  const { data: last } = useQuery<Last>({ queryKey: LAST, queryFn: skipToken, staleTime: Infinity, gcTime: Infinity });
  // The latest question, asked here or before the panel last changed: still being answered, failed, or answered.
  const latest = useMutationState({ filters: { mutationKey: ASKING }, select: ({ state }) => state as MutationState<AskAnswer, Error, string> }).at(-1);
  const pending = latest?.status === "pending";
  const failure = latest?.status === "error" ? latest.error : null;
  const [draft, setDraft] = useState(() => latest?.variables ?? last?.question ?? "");
  const asking = useMutation({
    mutationKey: ASKING,
    mutationFn: (question: string) =>
      fetchApi<AskAnswer>("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) }),
    // It runs even if the panel has changed by then.
    onSuccess: (answer, question) => client.setQueryData<Last>(LAST, { question, answer }),
  });
  const shown = pending || failure ? undefined : last?.answer;

  function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || pending) return;
    setDraft(trimmed);
    asking.mutate(trimmed);
  }

  return (
    <div className="flex min-h-full flex-col gap-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
        className="flex items-center gap-1.5"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Question"
          placeholder="Ask about a thesis check or a DCA zone"
          maxLength={MAX_QUESTION}
          autoComplete="off"
          // Opening ASK from the command bar moves the typing here.
          autoFocus
          className="min-w-0 flex-1 rounded-sm border border-border bg-panel px-1.5 py-0.5 placeholder:text-muted focus:border-amber focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending || !draft.trim()}
          className="rounded-sm px-1.5 py-0.5 text-muted hover:bg-border hover:text-foreground disabled:opacity-50 disabled:hover:bg-transparent"
        >
          Ask
        </button>
      </form>

      {!latest && !last && (
        <section aria-label="Examples">
          <h3 className="mb-1 text-xs tracking-wider text-muted uppercase">Try</h3>
          <ul>
            {EXAMPLES.map((example) => (
              <li key={example}>
                <button type="button" onClick={() => ask(example)} className={`w-full ${BUTTON}`}>
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pending && (
        <p role="status" className="text-muted">
          Asking the model on this PC… The first question in a while loads it, which can take a minute.
        </p>
      )}
      {failure && (
        <p role="alert" className="text-down">
          {failure.message}
        </p>
      )}
      {shown && <Answer answer={shown} onOpen={onOpen} />}

      <p className="mt-auto text-xs text-muted">A small model on this PC. It can be wrong. Not investment advice.</p>
    </div>
  );
}

function Answer({ answer: { answer, calls, model, ms }, onOpen }: { answer: AskAnswer; onOpen: (command: Command) => void }) {
  return (
    <section aria-label="Answer" className="flex flex-col gap-1.5">
      <p className="whitespace-pre-wrap">{answer}</p>
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
        <span>{calls.length === 0 ? "No tools used" : "From"}</span>
        {calls.map((call, i) => (
          <Call key={i} call={call} onOpen={onOpen} />
        ))}
        <span>
          · {model} · {(ms / 1000).toFixed(1)} s
        </span>
      </p>
    </section>
  );
}

/** One tool call: opens the panel it read, e.g. `NVDA THS`, unless it failed. */
function Call({ call: { name, input, isError }, onOpen }: { call: AskCall; onOpen: (command: Command) => void }) {
  const symbol = typeof input.symbol === "string" ? input.symbol.trim().toUpperCase() || undefined : undefined;
  const label = `${name}(${symbol ?? ""})`;
  const fn = PANEL_OF[name];
  if (isError || !symbol || !fn) return <span className={isError ? "text-down" : undefined}>{isError ? `${label} failed` : label}</span>;
  return (
    <button type="button" onClick={() => onOpen({ fn, symbol, args: [] })} title={`Open ${symbol} ${fn}`} className={`text-link ${BUTTON}`}>
      {label}
    </button>
  );
}
