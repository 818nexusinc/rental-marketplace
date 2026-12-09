import type { InputHTMLAttributes, ReactNode } from "react";

export const inputClass =
  "w-full min-h-11 rounded-2xl border-2 border-zinc-300 bg-white px-4 py-2 text-base text-ink transition-colors hover:border-zinc-400 focus:border-ink aria-[invalid=true]:border-red-700";
export const buttonClass =
  "press inline-flex min-h-11 items-center justify-center rounded-full border-2 border-ink bg-rent px-5 py-2 text-sm font-bold text-white shadow-ink-sm hover:bg-emerald-800 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none";

export function Field(props: { label: string; name: string; error?: string[]; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const { label, name, error, hint, ...input } = props;
  const describedBy = [error?.length ? `${name}-error` : null, hint ? `${name}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-bold text-ink">{label}</label>
      <input id={name} name={name} className={inputClass} aria-invalid={error?.length ? true : undefined} aria-describedby={describedBy} {...input} />
      {hint ? <p id={`${name}-hint`} className="text-sm text-zinc-600">{hint}</p> : null}
      {error?.length ? <p id={`${name}-error`} className="text-sm font-semibold text-red-700">{error[0]}</p> : null}
    </div>
  );
}

export function FormMessage({ error, message }: { error?: string; message?: string }) {
  if (error) return <p role="alert" className="animate-rise rounded-2xl border-2 border-red-700 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">{error}</p>;
  if (message) return <p role="status" className="animate-rise rounded-2xl border-2 border-kelp bg-kelp-soft px-4 py-3 text-sm font-semibold text-ink">{message}</p>;
  return null;
}
