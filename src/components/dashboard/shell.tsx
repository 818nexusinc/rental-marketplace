import type { ReactNode } from "react";

/**
 * Frame shared by every dashboard (store, customer account, staff): a side column on wide screens,
 * a top strip with scrolling tabs on phones, and a quiet grey work area where cards sit in white.
 */
export function DashboardShell({ side, notice, children }: { side: ReactNode; notice?: ReactNode; children: ReactNode }) {
  return (
    <div className="dash flex-1 bg-fog">
      <div className="w-full lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 lg:px-8">
        <aside className="border-b border-line bg-white lg:sticky lg:top-4 lg:self-start lg:border-0 lg:bg-transparent lg:py-8">
          {side}
        </aside>
        <div className="dash-content min-w-0">{notice}{children}</div>
      </div>
    </div>
  );
}

/** Heading block for a dashboard page. */
export function DashHeader({ eyebrow, title, children }: { eyebrow?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <p className="text-sm text-zinc-500">{eyebrow}</p> : null}
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
      </div>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </header>
  );
}

/** White panel with an optional title row and link. */
export function Panel({ title, id, link, children, className = "" }: { title?: ReactNode; id?: string; link?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={title && id ? id : undefined} className={`rounded-2xl border border-line bg-white p-5 sm:p-6 ${className}`}>
      {title ? (
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 id={id} className="text-base font-semibold text-ink">{title}</h2>
          {link}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export const secondaryButton = "press inline-flex items-center gap-2 rounded-lg border border-line-strong bg-white px-4 py-2.5 text-sm font-semibold text-ink hover:border-ink";
export const primaryButton = "press inline-flex items-center gap-2 rounded-lg bg-rent px-4 py-2.5 text-sm font-semibold text-white hover:bg-rent-dark";
