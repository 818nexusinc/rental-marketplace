"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "./icons";

export interface DashItem {
  key: string;
  href: string;
  label: string;
  icon: IconName;
  /** Highlight only on this exact path (for the overview). */
  exact?: boolean;
  section?: string;
}

/** A store, or any other "which one am I working on" choice, carried in the URL as ?<param>=id. */
export interface DashContext { id: string; name: string; sub?: string | null; href?: string | null }

export interface DashNavProps {
  label: string;
  items: DashItem[];
  /** Small counts beside items, per context id ("" when there are no contexts). */
  badges?: Record<string, Record<string, number>>;
  contexts?: DashContext[];
  contextParam?: string;
  switchLabel?: string;
  visitLabel?: string;
  action?: { href: string; label: string };
}

export function DashNav(props: DashNavProps) {
  const path = usePathname();
  const params = useSearchParams();
  return <DashNavView {...props} path={path} current={props.contextParam ? params.get(props.contextParam) : null} />;
}

function withParam(href: string, key: string | undefined, value: string | null): string {
  if (!key || !value) return href;
  return `${href}${href.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

/** Renders without hooks too, so it can stand in while the page streams (nothing highlighted). */
export function DashNavView({ label, items, badges, contexts, contextParam, switchLabel, visitLabel, action, path, current }: DashNavProps & { path: string; current: string | null }) {
  const ctx = contexts?.find((c) => c.id === current) ?? contexts?.[0] ?? null;
  const keep = ctx && contexts && contexts.length > 1 ? ctx.id : null;
  const counts = badges?.[ctx?.id ?? ""] ?? {};
  const isActive = (i: DashItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`));

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      {ctx ? (
        <div className="flex items-center gap-3 px-4 pt-4 lg:px-0 lg:pt-0">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ink text-base font-semibold text-white">
            {ctx.name.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">{ctx.name}</p>
            {ctx.href ? (
              <a href={ctx.href} className="inline-flex items-center gap-1 text-sm text-rent hover:underline">
                {visitLabel}<Icon name="external" className="h-3.5 w-3.5" />
              </a>
            ) : ctx.sub ? <p className="truncate text-sm text-zinc-500">{ctx.sub}</p> : null}
          </div>
          {contexts && contexts.length > 1 ? (
            <details className="relative">
              <summary className="cursor-pointer rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm font-medium text-zinc-700 hover:border-line-strong">{switchLabel}</summary>
              <ul className="absolute right-0 z-20 mt-2 w-60 rounded-xl border border-line bg-white p-1.5 shadow-card">
                {contexts.map((c) => (
                  <li key={c.id}>
                    <Link href={withParam("/sell", contextParam, c.id)} aria-current={c.id === ctx.id ? "true" : undefined}
                      className="flex items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-fog aria-[current]:font-semibold">
                      <span className="truncate">{c.name}</span>
                      {c.id === ctx.id ? <Icon name="check" className="h-4 w-4 text-rent" /> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      {action ? (
        <Link href={withParam(action.href, contextParam, keep)}
          className="press mx-4 hidden items-center justify-center gap-2 rounded-lg bg-rent px-4 py-2.5 text-sm font-semibold text-white hover:bg-rent-dark lg:mx-0 lg:flex">
          <Icon name="plus" className="h-4 w-4" />{action.label}
        </Link>
      ) : null}

      <nav aria-label={label}>
        <ul className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-3 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
          {items.map((i, idx) => {
            const active = isActive(i);
            const n = counts[i.key] ?? 0;
            const heading = i.section && i.section !== items[idx - 1]?.section ? i.section : null;
            return (
              <li key={i.key} className="shrink-0">
                {heading ? <p className="mt-4 mb-1 hidden px-3 text-xs font-semibold text-zinc-500 lg:block">{heading}</p> : null}
                <Link href={withParam(i.href, contextParam, keep)} aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-full border px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors lg:rounded-lg lg:border-0 lg:px-3 ${
                    active ? "border-ink bg-ink text-white lg:bg-white lg:text-ink lg:shadow-ink-sm" : "border-line bg-white text-zinc-700 hover:border-line-strong lg:bg-transparent lg:hover:bg-white"}`}>
                  <Icon name={i.icon} className={`hidden h-5 w-5 lg:block ${active ? "text-rent" : "text-zinc-500"}`} />
                  <span className="flex-1">{i.label}</span>
                  {n > 0 ? (
                    <span className={`min-w-5 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums ${active ? "bg-white text-ink lg:bg-rent lg:text-white" : "bg-rent text-white"}`}>
                      {n > 99 ? "99+" : n}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
