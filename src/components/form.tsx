import type { InputHTMLAttributes, ReactNode } from "react";

export const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-emerald-600";
export const buttonClass =
  "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700";

export function Field(props: { label: string; name: string; error?: string[]; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const { label, name, error, hint, ...input } = props;
  const describedBy = [error?.length ? `${name}-error` : null, hint ? `${name}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-zinc-900">{label}</label>
      <input id={name} name={name} className={inputClass} aria-invalid={error?.length ? true : undefined} aria-describedby={describedBy} {...input} />
      {hint ? <p id={`${name}-hint`} className="text-xs text-zinc-500">{hint}</p> : null}
      {error?.length ? <p id={`${name}-error`} className="text-xs text-red-700">{error[0]}</p> : null}
    </div>
  );
}

export function FormMessage({ error, message }: { error?: string; message?: string }) {
  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>;
  if (message) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{message}</p>;
  return null;
}
