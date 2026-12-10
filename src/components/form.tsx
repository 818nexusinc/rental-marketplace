import type { InputHTMLAttributes, ReactNode } from "react";

export const inputClass =
  "w-full min-h-11 rounded-lg border border-line-strong bg-white px-3.5 py-2 text-base text-ink transition-[border-color,box-shadow] hover:border-zinc-400 focus:border-accent focus:shadow-[0_0_0_4px_var(--color-accent-soft)] focus:outline-none aria-[invalid=true]:border-danger";
export const buttonClass =
  "press inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2 text-[15px] font-semibold text-white hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-60";

export function Field(props: { label: string; name: string; error?: string[]; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const { label, name, error, hint, ...input } = props;
  const describedBy = [error?.length ? `${name}-error` : null, hint ? `${name}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-semibold text-ink">{label}</label>
      <input id={name} name={name} className={inputClass} aria-invalid={error?.length ? true : undefined} aria-describedby={describedBy} {...input} />
      {hint ? <p id={`${name}-hint`} className="text-sm text-zinc-600">{hint}</p> : null}
      {error?.length ? <p id={`${name}-error`} className="text-sm font-semibold text-red-700">{error[0]}</p> : null}
    </div>
  );
}

export function FormMessage({ error, message }: { error?: string; message?: string }) {
  if (error) return <p role="alert" className="enter rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</p>;
  if (message) return <p role="status" className="enter rounded-lg border border-kelp/30 bg-kelp-soft px-4 py-3 text-sm font-medium text-ink">{message}</p>;
  return null;
}
