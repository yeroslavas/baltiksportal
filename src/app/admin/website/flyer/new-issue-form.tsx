"use client";

import { useActionState } from "react";
import { submitOnEnter } from "@/lib/submit-on-enter";
import { createIssue, type ActionState } from "./actions";

const initialState: ActionState = { error: null, success: null };

const inputClass =
  "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-200";

export function NewIssueForm({ nextNumber, today }: { nextNumber: number; today: string }) {
  const [state, formAction, pending] = useActionState(createIssue, initialState);

  return (
    <form action={formAction} onKeyDown={submitOnEnter} className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_8rem_11rem_auto] sm:items-end">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="new-title" className="text-sm font-medium text-stone-700">
          Title *
        </label>
        <input id="new-title" name="title" required placeholder="e.g. The Holiday Issue" className={inputClass} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="new-number" className="text-sm font-medium text-stone-700">
          Issue no.
        </label>
        <input id="new-number" name="number" type="number" min={1} defaultValue={nextNumber} className={inputClass} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="new-date" className="text-sm font-medium text-stone-700">
          Date
        </label>
        <input id="new-date" name="issue_date" type="date" defaultValue={today} className={inputClass} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create draft"}
      </button>
      {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-4">{state.error}</p>}
    </form>
  );
}
