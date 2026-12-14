"use client";

import { useEffect, useRef, useState } from "react";

/** Copies text for posting by hand; says so for a moment. */
export function CopyButton({ text, label = "Copy text", done: doneLabel = "Copied ✓", className = "" }: { text: string; label?: string; done?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  return (
    <button type="button" className={className} onClick={async () => {
      try { await navigator.clipboard.writeText(text); } catch { return; }
      setDone(true);
      if (t.current) clearTimeout(t.current);
      t.current = setTimeout(() => setDone(false), 2000);
    }}>
      <span aria-live="polite">{done ? doneLabel : label}</span>
    </button>
  );
}
