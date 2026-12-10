"use client";

import { Children, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface StepInfo { title: string; hint?: string }

/**
 * Splits one form into steps. Every step stays in the page (so all fields submit together);
 * only the current one shows. "Continue" checks the current step's fields first, Enter moves
 * on instead of submitting early, and a server error jumps back to the step that has it.
 */
export function FormSteps({ steps, children, submit, errorFields, fr = false, accent = "rent" }: {
  steps: StepInfo[];
  children: ReactNode;
  /** Buttons shown on the last step. */
  submit: ReactNode;
  /** Field names the server rejected: the form opens at the first step that holds one. */
  errorFields?: string[];
  fr?: boolean;
  accent?: "rent" | "buy" | "give" | "ink";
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
  const text = accent === "ink" ? "text-ink" : "text-accent";
  const theme = accent === "ink" ? "" : `theme-${accent}`;

  return (
    <div ref={root} onKeyDown={onKeyDown} className={`flex flex-col gap-6 ${theme}`}>
      <nav aria-label={t("Steps", "Étapes")}>
        <ol className="flex gap-1.5">
          {steps.map((s, i) => (
            <li key={s.title} className="flex-1">
              <button type="button" onClick={() => go(i)} disabled={i > reached && i > step + 1}
                aria-current={i === step ? "step" : undefined}
                className="group flex w-full flex-col gap-2 text-left disabled:cursor-default">
                <span className={`h-1.5 w-full rounded-full transition-colors duration-300 ${i <= step ? tone : "bg-line"}`} />
                <span className={`hidden text-xs font-semibold sm:block ${i === step ? text : i < step ? "text-ink" : "text-zinc-500"}`}>
                  {i < step ? "✓ " : ""}{s.title}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div>
        <p className="text-sm text-zinc-500">{fr ? `Étape ${step + 1} sur ${steps.length}` : `Step ${step + 1} of ${steps.length}`}</p>
        <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold text-ink outline-none">{steps[step]?.title}</h2>
        {steps[step]?.hint ? <p className="mt-1 text-zinc-600">{steps[step].hint}</p> : null}
      </div>

      {panels.map((panel, i) => (
        <div key={i} data-step={i} hidden={i !== step} className="step-panel flex flex-col gap-5">{panel}</div>
      ))}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        {step > 0 ? (
          <button type="button" onClick={() => go(step - 1)}
            className="press inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-white px-5 text-[15px] font-semibold text-ink hover:border-ink">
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
  );
}
