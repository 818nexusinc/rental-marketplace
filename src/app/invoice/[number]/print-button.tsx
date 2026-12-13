"use client";

export function PrintButton({ label }: { label: string }) {
  return <button type="button" onClick={() => window.print()} className="print:hidden rounded-lg bg-ink px-4 py-2 font-semibold text-white">{label}</button>;
}
