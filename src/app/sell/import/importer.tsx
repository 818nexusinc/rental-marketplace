"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { unzipSync } from "fflate";
import { buttonClass, inputClass } from "@/components/form";
import { conditionFrom, dedupe, guessCategory, listingsFromJson, parsePastedListing, priceToCents, stripContact, type ImportedListing } from "@/modules/listings/facebook-import";
import { FB_IMPORT_KEY, readCollected, type CollectedListing } from "@/modules/listings/facebook-collector";
import { preparePhoto } from "../listings/photo-picker";
import { uploadPhoto } from "../listings/actions";
import { importFacebookPhotoAction, importListingsAction, publishListingsAction, type ImportItem, type PublishResult } from "./actions";
import { prepareReader, readScreenshot, stopReader } from "./screenshot-reader";
import { OneClickImport } from "./one-click";

type Mode = "sell" | "rent" | "give";
type Condition = "new" | "like_new" | "good" | "fair";
interface Row extends ImportedListing {
  id: number;
  selected: boolean;
  mode: Mode;
  condition: Condition;
  price: string;
  /** Photos for this row: from the ZIP, or added by hand for pasted items. */
  blobs: Blob[];
  /** Photo addresses on Facebook's image servers (one-click import); copied over on import. */
  remote: string[];
  /** Read from Facebook's listing card only: no description yet. */
  partial?: boolean;
  status?: { ok: true; productId: string } | { ok: false; error: string } | "working";
  /** After import: going live. */
  live?: PublishResult | "working";
}
export interface CategoryChoice { slug: string; name: string }

const MAX_ZIP = 600 * 1024 * 1024;
const IMG = /\.(jpe?g|png|webp)$/i;
let nextId = 1;

function toRow(it: ImportedListing, blobs: Blob[] = []): Row {
  return {
    ...it, id: nextId++, selected: it.likelyOwn, blobs, remote: [],
    mode: it.priceCents === 0 ? "give" : "sell",
    condition: conditionFrom(it.description),
    price: it.priceCents ? (it.priceCents / 100).toFixed(it.priceCents % 100 ? 2 : 0) : "",
  };
}

/** Finds a photo the JSON points to, whatever top folder the ZIP was saved with. */
function findPhoto(files: Record<string, Uint8Array>, uri: string): Uint8Array | null {
  if (files[uri]) return files[uri];
  const key = Object.keys(files).find((k) => k.endsWith(`/${uri}`) || uri.endsWith(`/${k}`) || k.endsWith(uri.split("/").slice(-2).join("/")));
  return key ? files[key] : null;
}

/** A listing read by the "Pluvo: import from Facebook" bookmark → a draft row. */
function fromCollected(c: CollectedListing): Row {
  const t = stripContact(c.title);
  const d = stripContact(c.description);
  const title = (t.text || "Item from Facebook").slice(0, 120);
  const priceCents = c.price == null ? priceToCents(c.priceText) : Math.round(c.price * 100);
  const row = toRow({
    source: "facebook", title, description: d.text.slice(0, 4000), priceCents, photos: [],
    category: guessCategory(d.text, undefined, title), likelyOwn: !c.sold, removed: t.removed + d.removed,
  });
  return { ...row, remote: c.photos, partial: c.partial, condition: c.condition ?? conditionFrom(`${c.conditionText} ${c.description}`) };
}

export function Importer({ organizationId, categories, fr }: { organizationId: string; categories: CategoryChoice[]; fr: boolean }) {
  const t = (en: string, frText: string) => (fr ? frText : en);
  const [rows, setRows] = useState<Row[]>([]);
  const [paste, setPaste] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Screenshots being read: how many done of how many. */
  const [reading, setReading] = useState<{ done: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => () => { void stopReader(); }, []);
  const known = useMemo(() => new Set(categories.map((c) => c.slug)), [categories]);
  /** How many listings just arrived from the Facebook bookmark (for the welcome line). */
  const [arrived, setArrived] = useState(0);
  useEffect(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(FB_IMPORT_KEY); localStorage.removeItem(FB_IMPORT_KEY); } catch { /* storage off */ }
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as { at?: number; items?: unknown };
      if (!saved.at || Date.now() - saved.at > 24 * 3600_000) return; // stale
      const got = readCollected(saved).map((c) => { const r = fromCollected(c); return { ...r, category: known.has(r.category) ? r.category : categories[0]?.slug ?? r.category }; });
      if (!got.length) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hand-over from the bookmark
      setRows((rs) => [...got, ...rs]);
      setArrived(got.length);
      requestAnimationFrame(() => document.getElementById("import-list")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch { /* unreadable: ignore */ }
  }, [known, categories]);

  // Thumbnails for photos read from the ZIP.
  const thumbs = useMemo(() => new Map(rows.map((r) => [r.id, r.blobs[0] ? URL.createObjectURL(r.blobs[0]) : null])), [rows]);
  useEffect(() => () => { for (const u of thumbs.values()) if (u) URL.revokeObjectURL(u); }, [thumbs]);

  const update = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const fit = (it: ImportedListing): ImportedListing => ({ ...it, category: known.has(it.category) ? it.category : categories[0]?.slug ?? it.category });

  async function readFiles(list: FileList | null) {
    if (!list?.length) return;
    setNote(null);
    const found: Row[] = [];
    for (const file of [...list]) {
      try {
        if (/\.json$/i.test(file.name)) {
          const json = JSON.parse(await file.text());
          found.push(...dedupe(listingsFromJson(json, file.name)).map((it) => toRow(fit(it))));
        } else if (/\.zip$/i.test(file.name)) {
          if (file.size > MAX_ZIP) { setNote(t("That file is very large. When you download your information from Facebook, choose only Marketplace.", "Ce fichier est très gros. En téléchargeant vos informations Facebook, choisissez seulement Marketplace.")); continue; }
          const bytes = new Uint8Array(await file.arrayBuffer());
          const jsonFiles = unzipSync(bytes, { filter: (f) => /\.json$/i.test(f.name) && /marketplace/i.test(f.name) });
          const items: ImportedListing[] = [];
          for (const [name, data] of Object.entries(jsonFiles)) {
            try { items.push(...listingsFromJson(JSON.parse(new TextDecoder().decode(data)), name)); } catch { /* not a listing file */ }
          }
          const unique = dedupe(items);
          const wanted = new Set(unique.flatMap((i) => i.photos.map((p) => p.split("/").pop()!)));
          const photos = wanted.size ? unzipSync(bytes, { filter: (f) => IMG.test(f.name) && wanted.has(f.name.split("/").pop()!) }) : {};
          for (const it of unique) {
            const blobs = it.photos.map((p) => findPhoto(photos, p)).filter((b): b is Uint8Array => Boolean(b)).map((b) => new Blob([b.slice()]));
            found.push(toRow(fit(it), blobs));
          }
        } else {
          setNote(t(`${file.name}: choose the ZIP or JSON file Facebook gave you.`, `${file.name} : choisissez le fichier ZIP ou JSON fourni par Facebook.`));
        }
      } catch {
        setNote(t(`We couldn't read ${file.name}.`, `Impossible de lire ${file.name}.`));
      }
    }
    if (!found.length) setNote((n) => n ?? t("No Marketplace listings found in that file. Check that you chose Marketplace and the JSON format when downloading.", "Aucune annonce Marketplace trouvée. Vérifiez que vous avez choisi Marketplace et le format JSON au téléchargement."));
    setRows((rs) => [...rs, ...found]);
  }

  /** Each screenshot becomes a draft: text read on this device, the item's photo cut out of it. */
  async function readScreenshots(list: FileList | File[] | null) {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    setNote(null);
    setReading({ done: 0, total: files.length });
    const unread: string[] = [];
    for (const [i, file] of files.entries()) {
      try {
        const { listing, photo } = await readScreenshot(file);
        if (listing) {
          const row = toRow(fit({ ...listing, source: "screenshot" }), photo ? [photo] : []);
          setRows((rs) => [...rs, { ...row, condition: listing.condition }]);
        } else unread.push(file.name);
      } catch {
        setNote(t("The screenshot reader couldn't start. Check your connection and try again, or paste the listing's text below.", "Le lecteur de captures n'a pas pu démarrer. Vérifiez votre connexion et réessayez, ou collez le texte de l'annonce plus bas."));
        break;
      }
      setReading({ done: i + 1, total: files.length });
    }
    setReading(null);
    if (unread.length) setNote(t(`We couldn't find a listing in ${unread.join(", ")}. Make sure the title and price show in the screenshot.`, `Aucune annonce trouvée dans ${unread.join(", ")}. Assurez-vous que le titre et le prix sont visibles dans la capture.`));
  }

  /** People will paste a Facebook link; explain the faster way instead of doing nothing. */
  const pastedLink = /facebook\.com\/(marketplace|share|commerce)|fb\.me\/|m\.facebook\.com/i.test(paste);

  function addPasted() {
    const text = paste.split(/\r?\n/).filter((l) => !/^\s*https?:\/\//i.test(l)).join("\n");
    const it = parsePastedListing(text);
    if (!it) return;
    setRows((rs) => [...rs, toRow(fit(it))]);
    setPaste("");
  }

  async function importSelected() {
    const chosen = rows.filter((r) => r.selected && !(r.status && r.status !== "working" && r.status.ok));
    if (!chosen.length) return;
    setBusy(true);
    setNote(null);
    for (let i = 0; i < chosen.length; i += 10) {
      const batch = chosen.slice(i, i + 10);
      const payload: ImportItem[] = [];
      for (const r of batch) {
        update(r.id, { status: "working" });
        const photoPaths: string[] = [];
        // Photos from Facebook are copied by the server (Facebook's image servers only).
        for (const url of r.remote.slice(0, 10)) {
          try { const up = await importFacebookPhotoAction(organizationId, url); if (up.ok) photoPaths.push(up.path); } catch { /* skipped; the draft still saves */ }
        }
        for (const blob of r.blobs.slice(0, Math.max(0, 10 - photoPaths.length))) {
          try {
            const form = new FormData();
            form.set("organizationId", organizationId);
            form.set("photo", await preparePhoto(blob));
            const up = await uploadPhoto(form);
            if (up.ok) photoPaths.push(up.path);
          } catch { /* a photo that can't be read is skipped; the draft still saves */ }
        }
        const cents = r.mode === "give" ? 0 : priceToCents(r.price);
        payload.push({ title: r.title, description: r.description, category: r.category, condition: r.condition, mode: r.mode, priceCents: cents, photoPaths });
      }
      try {
        const results = await importListingsAction(organizationId, payload);
        batch.forEach((r, k) => update(r.id, { status: results[k] ?? { ok: false, error: t("Not saved.", "Non enregistré.") }, selected: !(results[k]?.ok) }));
      } catch {
        batch.forEach((r) => update(r.id, { status: { ok: false, error: t("Not saved. Please try again.", "Non enregistré. Veuillez réessayer.") } }));
      }
    }
    setBusy(false);
  }

  /** Publishes imported drafts (all of them, or one). Each still passes every check. */
  async function publish(ids: number[]) {
    const targets = rows.filter((r) => ids.includes(r.id) && r.status && r.status !== "working" && r.status.ok && !(r.live && r.live !== "working" && r.live.ok));
    if (!targets.length) return;
    setNote(null);
    for (const r of targets) update(r.id, { live: "working" });
    for (let i = 0; i < targets.length; i += 20) {
      const batch = targets.slice(i, i + 20);
      try {
        const results = await publishListingsAction(organizationId, batch.map((r) => (r.status as { ok: true; productId: string }).productId));
        batch.forEach((r, k) => update(r.id, { live: results[k] ?? { ok: false, error: t("Not published.", "Non publiée.") } }));
      } catch {
        batch.forEach((r) => update(r.id, { live: { ok: false, error: t("Not published. Please try again.", "Non publiée. Veuillez réessayer.") } }));
      }
    }
  }
  const imported = rows.filter((r) => r.status && r.status !== "working" && r.status.ok);
  const unpublished = imported.filter((r) => !(r.live && r.live !== "working" && r.live.ok));
  const liveCount = imported.length - unpublished.length;
  const publishing = rows.some((r) => r.live === "working");

  const selected = rows.filter((r) => r.selected).length;
  const saved = rows.filter((r) => r.status && r.status !== "working" && r.status.ok).length;

  return (
    <div className="flex flex-col gap-8">
      {/* Computers: every listing in one click (bookmark). Phones: screenshots, below. */}
      <OneClickImport fr={fr} />

      {/* 1. Screenshots: the quickest way, especially on a phone. */}
      <section className="flex flex-col gap-5 rounded-3xl bg-rent-soft/60 p-5 ring-1 ring-rent/15 sm:p-7">
        {/* On phones the button comes right after the heading, the how-to after it. */}
        <div className="order-1 flex flex-col gap-2">
          <span className="w-fit rounded-full bg-rent px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">{t("On your phone", "Sur votre téléphone")}</span>
          <h2 className="text-2xl font-bold tracking-tight">{t("Screenshot your Facebook listings", "Faites une capture de vos annonces Facebook")}</h2>
          <p className="max-w-2xl text-zinc-700">{t("We read the title, price, condition and description, and cut out the item's photo. Add as many screenshots as you like, one per listing.", "Nous lisons le titre, le prix, l'état et la description, et découpons la photo de l'article. Ajoutez autant de captures que vous voulez, une par annonce.")}</p>
        </div>
        <ol className="order-3 grid gap-3 sm:order-2 sm:grid-cols-3">
          {[
            t("Open one of your listings on Facebook Marketplace.", "Ouvrez une de vos annonces sur Facebook Marketplace."),
            t("Take a screenshot showing the photo, title and price (description too, if it fits).", "Faites une capture montrant la photo, le titre et le prix (et la description, si elle tient)."),
            t("Add your screenshots here, several at once. Check the drafts and import.", "Ajoutez vos captures ici, plusieurs à la fois. Vérifiez les brouillons et importez."),
          ].map((step, n) => (
            <li key={n} className="flex items-start gap-3 rounded-2xl bg-white p-3.5 text-sm font-medium shadow-sm">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-rent text-sm font-bold text-white">{n + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <label
          onMouseEnter={prepareReader} onFocus={prepareReader} onTouchStart={prepareReader}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void readScreenshots(e.dataTransfer.files); }}
          className={`order-2 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed bg-white px-6 py-8 sm:order-3 text-center transition ${dragging ? "border-rent bg-rent-soft/40" : "border-rent/40 hover:border-rent"} ${reading ? "pointer-events-none opacity-70" : ""}`}>
          <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-rent text-white">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10.5" r="1.8" /><path d="m21 16-5-5-9 8" /></svg>
          </span>
          <span className="text-lg font-semibold">{reading ? t(`Reading screenshot ${Math.min(reading.done + 1, reading.total)} of ${reading.total}…`, `Lecture de la capture ${Math.min(reading.done + 1, reading.total)} sur ${reading.total}…`) : t("Add screenshots", "Ajouter des captures")}</span>
          <span className="text-sm text-zinc-600">{reading ? t("The first one takes a few extra seconds while the reader gets ready.", "La première prend quelques secondes de plus, le temps de préparer le lecteur.") : t("Choose from your photos, or drop them here", "Choisissez dans vos photos, ou déposez-les ici")}</span>
          {reading ? (
            <span className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={reading.total} aria-valuenow={reading.done}>
              <span className="block h-full rounded-full bg-rent transition-[width] duration-500" style={{ width: `${Math.max(8, (reading.done / reading.total) * 100)}%` }} />
            </span>
          ) : null}
          <input type="file" accept="image/*" multiple className="sr-only" disabled={Boolean(reading)} onChange={(e) => { void readScreenshots(e.currentTarget.files); e.currentTarget.value = ""; }} />
        </label>
        <details className="order-3 text-sm text-zinc-700 sm:order-4">
          <summary className="cursor-pointer font-semibold text-rent-dark">{t("How do I take a screenshot?", "Comment faire une capture d'écran?")}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>{t("iPhone: press the side button and volume up together.", "iPhone : appuyez en même temps sur le bouton latéral et le volume +.")}</li>
            <li>{t("Android: press the power button and volume down together.", "Android : appuyez en même temps sur le bouton d'alimentation et le volume -.")}</li>
            <li>{t("Windows: Windows + Shift + S. Mac: Command + Shift + 4.", "Windows : Windows + Maj + S. Mac : Commande + Maj + 4.")}</li>
          </ul>
        </details>
        <p className="order-4 text-xs text-zinc-600 sm:order-5">{t("Screenshots are read on your device and never uploaded. Only the drafts you import are sent.", "Les captures sont lues sur votre appareil et ne sont jamais téléversées. Seuls les brouillons importés sont envoyés.")}</p>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-5">
          <h2 className="text-lg font-semibold">{t("Paste the text", "Collez le texte")}</h2>
          <p className="text-sm text-zinc-600">{t("On a computer: open your listing, select the title, price and description, copy and paste here. Add the photos after.", "Sur un ordinateur : ouvrez votre annonce, sélectionnez le titre, le prix et la description, copiez et collez ici. Ajoutez les photos ensuite.")}</p>
          <textarea value={paste} onChange={(e) => setPaste(e.currentTarget.value)} rows={6} className={inputClass} placeholder={t("Coleman 6-person tent\nCA$120\nUsed twice, all poles included.", "Tente Coleman 6 personnes\n120 $\nUtilisée deux fois, piquets inclus.")} />
          {pastedLink ? (
            <p role="status" className="rounded-lg bg-give-soft p-3 text-sm text-ink">
              {t("Facebook doesn't let other apps open its listing links. Use the one-click import above on a computer, or add a screenshot of the listing: the photo comes too.", "Facebook ne permet pas aux autres applications d'ouvrir ses liens d'annonces. Utilisez l'importation en un clic ci-dessus sur un ordinateur, ou ajoutez une capture de l'annonce : la photo suit.")}
            </p>
          ) : null}
          <button type="button" onClick={addPasted} disabled={!paste.trim() || (pastedLink && !paste.replace(/^\s*https?:\/\/\S+\s*$/gim, "").trim())} className={`${buttonClass} w-fit disabled:opacity-50`}>{t("Add to the list", "Ajouter à la liste")}</button>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-5">
          <h2 className="text-lg font-semibold">{t("Facebook's download file", "Le fichier de téléchargement Facebook")}</h2>
          <p className="text-sm text-zinc-600">{t("Many listings? Facebook can send you a file with all of them and their photos. It can take Facebook a few hours to prepare.", "Beaucoup d'annonces? Facebook peut vous envoyer un fichier avec toutes vos annonces et leurs photos. Sa préparation peut prendre quelques heures.")}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-600">
            <li>{t("On Facebook, open Settings, then Accounts Centre, then Your information and permissions, then Download your information.", "Sur Facebook, ouvrez Paramètres, puis Espace Comptes, puis Vos informations et autorisations, puis Télécharger vos informations.")}</li>
            <li>{t("Choose only Marketplace, format JSON, and media quality you like.", "Choisissez seulement Marketplace, le format JSON et la qualité des médias.")}</li>
            <li>{t("When Facebook says it's ready, download the ZIP and choose it here.", "Quand Facebook indique que c'est prêt, téléchargez le ZIP et choisissez-le ici.")}</li>
          </ol>
          <label className="mt-1 flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-line p-6 text-center text-sm hover:bg-fog">
            <span className="font-semibold">{t("Choose the ZIP or JSON file", "Choisir le fichier ZIP ou JSON")}</span>
            <span className="text-zinc-500">{t("It's read on your device; only the listings you import are sent.", "Il est lu sur votre appareil; seules les annonces importées sont envoyées.")}</span>
            <input type="file" accept=".zip,.json,application/zip,application/json" multiple className="sr-only" onChange={(e) => { void readFiles(e.currentTarget.files); e.currentTarget.value = ""; }} />
          </label>
        </div>
      </section>

      {note ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{note}</p> : null}

      {rows.length ? (
        <section id="import-list" className="flex scroll-mt-40 flex-col gap-3">
          {arrived ? (
            <p role="status" className="flex items-center gap-3 rounded-2xl bg-[#1877F2]/10 p-4 text-ink">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[#1877F2] text-white">
                <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
              </span>
              <span>{t(`${arrived} listing${arrived > 1 ? "s" : ""} arrived from Facebook, with descriptions, prices and photos. Check them, then import as drafts.`, `${arrived} annonce${arrived > 1 ? "s" : ""} reçue${arrived > 1 ? "s" : ""} de Facebook, avec descriptions, prix et photos. Vérifiez-les, puis importez-les en brouillon.`)}</span>
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{t(`${rows.length} found`, `${rows.length} trouvée(s)`)}{saved ? t(` · ${saved} saved as drafts`, ` · ${saved} enregistrée(s) en brouillon`) : ""}</h2>
            <button type="button" onClick={() => void importSelected()} disabled={busy || !selected} className={`${buttonClass} disabled:opacity-50`}>
              {busy ? t("Importing…", "Importation…") : t(`Import ${selected} as drafts`, `Importer ${selected} en brouillon`)}
            </button>
          </div>
          {imported.length ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-kelp-soft p-4 text-ink">
              <span>
                {unpublished.length
                  ? t(`${imported.length} saved as drafts. Check them, then publish: each one goes live (or to a quick review for some categories).`, `${imported.length} enregistrée(s) en brouillon. Vérifiez-les, puis publiez : chacune est mise en ligne (ou passe une brève vérification pour certaines catégories).`)
                  : t(`All ${liveCount} published. Share them from Your listings.`, `Les ${liveCount} sont publiées. Partagez-les depuis Vos annonces.`)}
              </span>
              {unpublished.length ? (
                <button type="button" onClick={() => void publish(unpublished.map((r) => r.id))} disabled={publishing}
                  className="press inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-white disabled:opacity-60">
                  {publishing ? t("Publishing…", "Publication…") : t(`Publish all ${unpublished.length}`, `Tout publier (${unpublished.length})`)}
                </button>
              ) : (
                <Link href={`/sell/listings?store=${organizationId}`} className="font-semibold underline">{t("Go to Your listings", "Aller à Vos annonces")}</Link>
              )}
            </div>
          ) : null}
          <p className="text-sm text-zinc-600">{t("Drafts aren't shown to anyone. Check each one, then publish it from your listings. Phone numbers, emails, links and payment outside the app are taken out: all contact stays in the app.", "Les brouillons ne sont visibles par personne. Vérifiez chacun, puis publiez-le depuis vos annonces. Les numéros, courriels, liens et paiements hors de l'application sont retirés : tous les échanges restent dans l'application.")}</p>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
            {rows.map((r) => {
              const thumb = thumbs.get(r.id) ?? r.remote[0] ?? null;
              const done = r.status && r.status !== "working" && r.status.ok ? r.status : null;
              return (
                <li key={r.id} className="grid gap-3 p-4 md:grid-cols-[auto_72px_minmax(0,1fr)] md:items-start">
                  <input type="checkbox" checked={r.selected} disabled={Boolean(done)} onChange={(e) => update(r.id, { selected: e.currentTarget.checked })}
                    aria-label={t(`Import ${r.title}`, `Importer ${r.title}`)} className="mt-2 size-5" />
                  <div className="size-[72px] overflow-hidden rounded-lg bg-fog">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
                    {thumb ? <img src={thumb} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center text-xs text-zinc-500">{r.blobs.length ? "" : t("No photo", "Sans photo")}</span>}
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                      <input value={r.title} maxLength={120} onChange={(e) => update(r.id, { title: e.currentTarget.value })} className={inputClass} aria-label={t("Title", "Titre")} />
                      <select value={r.mode} onChange={(e) => update(r.id, { mode: e.currentTarget.value as Mode })} className={inputClass} aria-label={t("How", "Comment")}>
                        <option value="sell">{t("Sell", "Vendre")}</option>
                        <option value="rent">{t("Rent (price per day)", "Louer (prix par jour)")}</option>
                        <option value="give">{t("Give away", "Donner")}</option>
                      </select>
                      <input value={r.mode === "give" ? "" : r.price} disabled={r.mode === "give"} inputMode="decimal" placeholder={r.mode === "give" ? t("Free", "Gratuit") : "$"}
                        onChange={(e) => update(r.id, { price: e.currentTarget.value })} className={inputClass} aria-label={t("Price", "Prix")} />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <select value={r.category} onChange={(e) => update(r.id, { category: e.currentTarget.value })} className={inputClass} aria-label={t("Category", "Catégorie")}>
                        {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                      </select>
                      <select value={r.condition} onChange={(e) => update(r.id, { condition: e.currentTarget.value as Condition })} className={inputClass} aria-label={t("Condition", "État")}>
                        <option value="new">{t("New", "Neuf")}</option>
                        <option value="like_new">{t("Like new", "Comme neuf")}</option>
                        <option value="good">{t("Good", "Bon")}</option>
                        <option value="fair">{t("Fair", "Passable")}</option>
                      </select>
                    </div>
                    {r.description ? <p className="line-clamp-2 text-sm text-zinc-600">{r.description}</p> : null}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
                      <span>{t(`${r.blobs.length + r.remote.length} photo(s)`, `${r.blobs.length + r.remote.length} photo(s)`)}</span>
                      {r.source === "facebook" ? <span className="font-semibold text-[#1877F2]">{t("From Facebook", "De Facebook")}</span> : null}
                      {r.partial ? <span className="text-warn">{t("Description not included: add it before publishing", "Description non incluse : ajoutez-la avant de publier")}</span> : null}
                      {r.source === "pasted" || r.source === "screenshot" || r.source === "facebook" ? (
                        <label className="cursor-pointer font-semibold text-rent underline">
                          {r.blobs.length ? t("Add more photos", "Ajouter d'autres photos") : t("Add photos", "Ajouter des photos")}
                          <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { const f = e.currentTarget.files; if (f) update(r.id, { blobs: [...r.blobs, ...f].slice(0, 10) }); }} />
                        </label>
                      ) : null}
                      {r.removed ? <span className="text-warn">{t(`Contact details taken out (${r.removed})`, `Coordonnées retirées (${r.removed})`)}</span> : null}
                      {!r.likelyOwn ? <span>{r.source === "facebook" ? t("Sold on Facebook: not ticked", "Vendu sur Facebook : non coché") : t("Looks like something you bought or saved", "Semble être un achat ou un article enregistré")}</span> : null}
                      {r.status === "working" ? <span>{t("Saving…", "Enregistrement…")}</span> : null}
                      {done && !(r.live && r.live !== "working" && r.live.ok) ? (
                        <>
                          <Link href={`/sell/listings/${done.productId}?store=${organizationId}`} className="font-semibold text-kelp underline">{t("Draft saved: review", "Brouillon enregistré : vérifier")}</Link>
                          <button type="button" onClick={() => void publish([r.id])} disabled={r.live === "working"}
                            className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-white disabled:opacity-60">{r.live === "working" ? t("Publishing…", "Publication…") : t("Publish", "Publier")}</button>
                        </>
                      ) : null}
                      {r.live && r.live !== "working" && r.live.ok ? (
                        <span className="font-semibold text-kelp">{r.live.status === "published" ? t("Live ✓", "En ligne ✓") : t("Sent for a quick review", "Envoyée pour une brève vérification")}</span>
                      ) : null}
                      {r.live && r.live !== "working" && !r.live.ok ? <span role="alert" className="text-red-700">{r.live.error}</span> : null}
                      {r.status && r.status !== "working" && !r.status.ok ? <span role="alert" className="text-red-700">{r.status.error}</span> : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
