import { type ReactNode, useEffect, useRef, useState } from "react";
import { localDate } from "@/lib/changes";
import { type Cash, type Edited, type Portfolio, putCash, putHolding, removeCash, removeHolding, type ValuedPortfolio } from "@/lib/portfolio";
import { BUTTON, FIELD, PRIMARY } from "./portfolioLook";

interface FormProps {
  portfolio: Portfolio;
  busy: boolean;
  /** Saves it, and once that's done, calls `done`. A failure leaves the form as it is. */
  onSave: (next: Portfolio, done: () => void) => void;
  /** The row was changed or left alone. */
  onClose: () => void;
  onRemove: (next: Portfolio, name: string) => void;
}

const NEW_HOLDING = { symbol: "", shares: "", cost: "", paid: "", price: "" };

/** Adds a holding, or changes `editing`. */
export function HoldingForm({ portfolio, editing, loading, onRemove, ...shared }: FormProps & { editing?: ValuedPortfolio["holdings"][number]; loading: boolean }) {
  const { base } = portfolio;
  const [typed, setTyped] = useState(
    editing
      ? {
          symbol: editing.symbol,
          shares: String(editing.shares),
          cost: String(editing.cost ?? ""),
          paid: editing.paid?.currency === base ? String(editing.paid.cost) : "",
          price: String(editing.own?.price ?? ""),
        }
      : NEW_HOLDING,
  );
  const type = (change: Partial<typeof typed>) => setTyped({ ...typed, ...change });
  return (
    <EditForm
      {...shared}
      edit={() => putHolding(portfolio, typed, localDate(new Date()), editing?.symbol)}
      onAdded={editing ? undefined : () => setTyped(NEW_HOLDING)}
      onRemove={editing && (() => onRemove(removeHolding(portfolio, editing.symbol), editing.symbol))}
    >
      <Field label="Symbol" placeholder="KO" value={typed.symbol} onChange={(symbol) => type({ symbol })} />
      <Field label="Shares" placeholder="10" value={typed.shares} onChange={(shares) => type({ shares })} />
      <Field label="Avg cost" placeholder="optional" value={typed.cost} onChange={(cost) => type({ cost })} />
      <Field label={`Avg cost, ${base}`} placeholder="optional" value={typed.paid} onChange={(paid) => type({ paid })} />
      {!loading && editing && !editing.quote && <Field label={`Price, ${editing.own?.currency ?? base}`} placeholder="Yahoo has none" value={typed.price} onChange={(price) => type({ price })} />}
      <p className="col-span-2 text-xs text-muted">Avg cost is for one share, in the currency it&apos;s quoted in. A foreign share&apos;s cost in {base} as well splits its gain into price and currency.</p>
    </EditForm>
  );
}

const NEW_CASH = { currency: "", amount: "" };

/** Adds cash in a currency, or changes `editing`. */
export function CashForm({ portfolio, editing, onRemove, ...shared }: FormProps & { editing?: Cash }) {
  const [typed, setTyped] = useState(editing ? { currency: editing.currency, amount: String(editing.amount) } : NEW_CASH);
  return (
    <EditForm
      {...shared}
      edit={() => putCash(portfolio, typed, editing?.currency)}
      onAdded={editing ? undefined : () => setTyped(NEW_CASH)}
      onRemove={editing && (() => onRemove(removeCash(portfolio, editing.currency), `${editing.currency} cash`))}
    >
      <Field label="Currency" placeholder="SEK" value={typed.currency} onChange={(currency) => setTyped({ ...typed, currency })} />
      <Field label="Amount" placeholder="1000" value={typed.amount} onChange={(amount) => setTyped({ ...typed, amount })} />
    </EditForm>
  );
}

interface EditFormProps extends Pick<FormProps, "busy" | "onSave" | "onClose"> {
  /** The portfolio with what's typed, or what's wrong with it. */
  edit: () => Edited;
  /** Once one is added: the form is ready for the next. Undefined when changing a row. */
  onAdded?: () => void;
  onRemove?: () => void;
  children: ReactNode;
}

function EditForm({ busy, edit, onSave, onClose, onAdded, onRemove, children }: EditFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const [invalid, setInvalid] = useState<string>();
  const focus = (field: number) => form.current?.querySelectorAll("input")[field]?.focus();
  // On the number to change, or a new one's name. In a narrow panel this brings the form into view too.
  const changing = onAdded === undefined;
  useEffect(() => focus(changing ? 1 : 0), [changing]);

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const edited = edit();
        setInvalid(edited.ok ? undefined : edited.error);
        if (!edited.ok) return;
        onSave(edited.portfolio, () => {
          if (!onAdded) return onClose();
          onAdded();
          focus(0);
        });
      }}
      className="grid grid-cols-2 gap-x-2 gap-y-2"
    >
      {children}
      {invalid && (
        <p role="alert" className="col-span-2 text-down">
          {invalid}
        </p>
      )}
      <div className="col-span-2 flex items-center gap-1.5">
        <button type="submit" disabled={busy} className={PRIMARY}>
          {onAdded ? "Add" : "Save"}
        </button>
        <button type="button" onClick={onClose} className={BUTTON}>
          {onAdded ? "Close" : "Cancel"}
        </button>
        {onRemove && (
          <button type="button" disabled={busy} onClick={onRemove} className={`${BUTTON} ml-auto text-down! hover:underline`}>
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

function Field({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" spellCheck={false} className={FIELD} />
    </label>
  );
}
