"use client";

import { Children, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { DraftStatus, useFormDraft } from "./form-draft";

export interface StepInfo { title: string; hint?: string }

/**
 * Splits one form into steps. Every step stays in the page (so all fields submit together);
 * only the current one shows. "Continue" checks the current step's fields first, Enter moves
 * on instead of submitting early, and a server error jumps back to the step that has it.
 * With `saveKey`, what people type is kept as a draft on this device and offered back later.
 * Wide screens show the steps as a list beside the form; phones show a progress bar.
 */
export function FormSteps({ steps, children, submit, errorFields, fr = false, accent = "rent", saveKey, compact = false }: {
  steps: StepInfo[];
  children: ReactNode;
  /** Buttons shown on the last step. */
  submit: ReactNode;
  /** Field names the server rejected: the form opens at the first step that holds one. */
  errorFields?: string[];
  fr?: boolean;
  accent?: "rent" | "buy" | "give" | "ink";
  /** Auto-save key (unique per form and record), e.g. `listing:${id}`. Leave out to turn drafts off. */
  saveKey?: string;
  /** Narrow places (sign-up card): progress bar only, no step list beside the form. */
  compact?: boolean;
}) {
  const panels = Children.toArray(children);
  const last = panels.length - 1;
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const t = (en: string, f: string) => (fr ? f : en);

  const errorKey = errorFields?.join("|") ?? "";
  const draft = useFormDraft(root, saveKey, errorKey || undefined);
  useEffect(() => {
    if (!errorKey || !root.current) return;
    for (const name of errorKey.split("|")) {
      const el = root.current.querySelector(`[name="${CSS.escape(name)}"]`);
      const panel = el?.closest<HTMLElement>("[data-step]");
      if (panel) {
        const i = Number(panel.dataset.step);
        setStep(i);
        return;
      }
    }
  }, [errorKey]);

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [step]);

  const valid = (i: number) => {
    const panel = root.current?.querySelector<HTMLElement>(`[data-step="${i}"]`);
    if (!panel) return true;
    for (const el of panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")) {
      if (!el.willValidate) continue;
      if (!el.checkValidity()) {
        el.reportValidity();
        return false;
      }
    }
    return true;
  };

  const go = (to: number) => {
    if (to > step) {
      for (let i = step; i < to; i++) if (!valid(i)) { if (i !== step) setStep(i); return; }
    }
    moved.current = true;
    setStep(to);
    setReached((r) => Math.max(r, to));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (e.key !== "Enter" || step === last || target.tagName === "TEXTAREA" || target.tagName === "BUTTON") return;
    if (target.tagName === "INPUT" || target.tagName === "SELECT") {
      e.preventDefault();
      go(step + 1);
    }
  };

  const tone = accent === "ink" ? "bg-ink" : "bg-accent";
  const theme = accent === "ink" ? "" : `theme-${accent}`;

  const stepButton = (i: number, layout: "bar" | "list") => {
    const s2 = steps[i];
    const disabled = i > reached && i > step + 1;
    const state = i === step ? "now" : i < step || i <= reached ? "done" : "todo";
    if (layout === "bar") {
      return (
        <button type="button" onClick={() => go(i)} disabled={disabled} aria-current={i === step ? "step" : undefined}
          aria-label={`${i + 1}. ${s2.title}`} className="flex w-full flex-col gap-2 text-left disabled:cursor-default">
          <span className={`h-1.5 w-full rounded-full transition-colors duration-300 ${i <= step ? tone : "bg-line"}`} />
        </button>
      );
    }
    return (
      <button type="button" onClick={() => go(i)} disabled={disabled} aria-current={i === step ? "step" : undefined}
        className={`group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors disabled:cursor-default ${i === step ? "bg-white shadow-card" : "hover:bg-white/70 disabled:hover:bg-transparent"}`}>
        <span aria-hidden="true" className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors ${
          state === "now" ? `${tone} text-white` : state === "done" && i < step ? "bg-ink text-white" : "border border-line-strong bg-white text-zinc-500"}`}>
          {i < step ? (
            <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10.5 3.2 3.2L15 7" /></svg>
          ) : i + 1}
        </span>
        <span className="min-w-0">
          <span className={`block text-[15px] font-semibold ${i === step ? "text-ink" : i < step ? "text-ink" : "text-zinc-500"}`}>{s2.title}</span>
          {s2.hint ? <span className="mt-0.5 line-clamp-2 block text-xs text-zinc-500">{s2.hint}</span> : null}
        </span>
      </button>
    );
  };

  return (
    <div ref={root} onKeyDown={onKeyDown} className={`grid gap-6 ${compact ? "" : "lg:grid-cols-[minmax(220px,280px)_minmax(0,1fr)] lg:gap-10"} ${theme}`}>
      {/* Wide screens: the steps as a list beside the form. */}
      <nav aria-label={t("Steps", "Étapes")} className={compact ? "hidden" : "hidden lg:block"}>
        <ol className="sticky top-6 flex flex-col gap-1 rounded-2xl bg-fog p-2">
          {steps.map((s2, i) => <li key={s2.title}>{stepButton(i, "list")}</li>)}
        </ol>
      </nav>

      <div className={`flex min-w-0 flex-col gap-6 ${compact ? "" : "rounded-2xl border border-line bg-white p-5 shadow-card sm:p-7"}`}>
        {/* Phones: a progress bar. */}
        <nav aria-label={t("Steps", "Étapes")} className={compact ? "" : "lg:hidden"}>
          <ol className="flex gap-1.5">
            {steps.map((s2, i) => <li key={s2.title} className="flex-1">{stepButton(i, "bar")}</li>)}
          </ol>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-zinc-500">{fr ? `Étape ${step + 1} sur ${steps.length}` : `Step ${step + 1} of ${steps.length}`}</p>
            <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold text-ink outline-none sm:text-2xl">{steps[step]?.title}</h2>
            {steps[step]?.hint ? <p className="mt-1 text-zinc-600">{steps[step].hint}</p> : null}
          </div>
        </div>
        {saveKey ? <DraftStatus draft={draft} fr={fr} /> : null}

        {panels.map((panel, i) => (
          <div key={i} data-step={i} hidden={i !== step} className="step-panel flex max-w-4xl flex-col gap-5">{panel}</div>
        ))}

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          {step > 0 ? (
            <button type="button" onClick={() => go(step - 1)}
              className="press inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-white px-5 text-[15px] font-semibold text-ink hover:border-ink">
              <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true"><path d="M13 4l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {t("Back", "Retour")}
            </button>
          ) : null}
          <div className="ml-auto flex flex-wrap gap-3">
            {step < last ? (
              <button type="button" onClick={() => go(step + 1)}
                className={`press inline-flex min-h-11 items-center gap-2 rounded-lg px-6 text-[15px] font-semibold text-white ${tone} hover:bg-accent-dark`}>
                {t("Continue", "Continuer")}
                <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true"><path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            ) : submit}
          </div>
        </div>
      </div>
    </div>
  );
}
