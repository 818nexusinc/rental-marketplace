import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A small, safe subset of Markdown for staff-written pages: "## " and "### " headings, "- " lists,
 * blank-line paragraphs, **bold** and [links](/path or https://...). No HTML is ever rendered.
 */
export function RichText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="flex max-w-[70ch] flex-col gap-4 leading-relaxed text-zinc-800">
      {blocks.map((b, i) => {
        if (b.startsWith("### ")) return <h3 key={i} className="text-lg font-semibold text-ink">{inline(b.slice(4))}</h3>;
        if (b.startsWith("## ")) return <h2 key={i} className="text-xl font-semibold text-ink">{inline(b.slice(3))}</h2>;
        const lines = b.split("\n");
        if (lines.every((l) => /^[-*] /.test(l))) return <ul key={i} className="list-disc space-y-1 pl-6">{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>;
        return <p key={i} className="whitespace-pre-line">{inline(b)}</p>;
      })}
    </div>
  );
}

function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]{1,120})\]\(((?:https:\/\/|\/)[^\s)]{0,300})\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1]) out.push(<strong key={k++}>{m[1]}</strong>);
    else if (m[3].startsWith("/")) out.push(<Link key={k++} href={m[3]} className="text-rent underline">{m[2]}</Link>);
    else out.push(<a key={k++} href={m[3]} rel="noopener noreferrer nofollow" target="_blank" className="text-rent underline">{m[2]}</a>);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
