"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { unzipSync } from "fflate";
import { buttonClass, inputClass } from "@/components/form";
import { conditionFrom, dedupe, listingsFromJson, parsePastedListing, priceToCents, type ImportedListing } from "@/modules/listings/facebook-import";
import { preparePhoto } from "../listings/photo-picker";
import { uploadPhoto } from "../listings/actions";
import { importListingsAction, type ImportItem } from "./actions";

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
  status?: { ok: true; productId: string } | { ok: false; error: string } | "working";
}
export interface CategoryChoice { slug: string; name: string }

const MAX_ZIP = 600 * 1024 * 1024;
const IMG = /\.(jpe?g|png|webp)$/i;
let nextId = 1;

function toRow(it: ImportedListing, blobs: Blob[] = []): Row {
  return {
    ...it, id: nextId++, selected: it.likelyOwn, blobs,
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

export function Importer({ organizationId, categories, fr }: { organizationId: string; categories: CategoryChoice[]; fr: boolean }) {
  const t = (en: string, frText: string) => (fr ? frText : en);
  const [rows, setRows] = useState<Row[]>([]);
  const [paste, setPaste] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const known = useMemo(() => new Set(categories.map((c) => c.slug)), [categories]);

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

  function addPasted() {
    const it = parsePastedListing(paste);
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
        for (const blob of r.blobs.slice(0, 10)) {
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

  const selected = rows.filter((r) => r.selected).length;
  const saved = rows.filter((r) => r.status && r.status !== "working" && r.status.ok).length;

  return (
    <div className="flex flex-col gap-8">
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-5">
          <h2 className="text-lg font-semibold">{t("1. Your Facebook download", "1. Votre téléchargement Facebook")}</h2>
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
        <div className="flex flex-col gap-3 rounded-2xl border border-line p-5">
          <h2 className="text-lg font-semibold">{t("2. Or paste a listing", "2. Ou collez une annonce")}</h2>
          <p className="text-sm text-zinc-600">{t("Open your listing on Facebook, select its title, price and description, copy, and paste here. Add the photos after.", "Ouvrez votre annonce sur Facebook, sélectionnez le titre, le prix et la description, copiez et collez ici. Ajoutez les photos ensuite.")}</p>
          <textarea value={paste} onChange={(e) => setPaste(e.currentTarget.value)} rows={6} className={inputClass} placeholder={t("Coleman 6-person tent\nCA$120\nUsed twice, all poles included.", "Tente Coleman 6 personnes\n120 $\nUtilisée deux fois, piquets inclus.")} />
          <button type="button" onClick={addPasted} disabled={!paste.trim()} className={`${buttonClass} w-fit disabled:opacity-50`}>{t("Add to the list", "Ajouter à la liste")}</button>
        </div>
      </section>

      {note ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{note}</p> : null}

      {rows.length ? (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{t(`${rows.length} found`, `${rows.length} trouvée(s)`)}{saved ? t(` · ${saved} saved as drafts`, ` · ${saved} enregistrée(s) en brouillon`) : ""}</h2>
            <button type="button" onClick={() => void importSelected()} disabled={busy || !selected} className={`${buttonClass} disabled:opacity-50`}>
              {busy ? t("Importing…", "Importation…") : t(`Import ${selected} as drafts`, `Importer ${selected} en brouillon`)}
            </button>
          </div>
          <p className="text-sm text-zinc-600">{t("Drafts aren't shown to anyone. Check each one, then publish it from your listings. Phone numbers, emails, links and payment outside the app are taken out: all contact stays in the app.", "Les brouillons ne sont visibles par personne. Vérifiez chacun, puis publiez-le depuis vos annonces. Les numéros, courriels, liens et paiements hors de l'application sont retirés : tous les échanges restent dans l'application.")}</p>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
            {rows.map((r) => {
              const thumb = thumbs.get(r.id);
              const done = r.status && r.status !== "working" && r.status.ok ? r.status : null;
              return (
                <li key={r.id} className="grid gap-3 p-4 md:grid-cols-[auto_72px_minmax(0,1fr)] md:items-start">
                  <input type="checkbox" checked={r.selected} disabled={Boolean(done)} onChange={(e) => update(r.id, { selected: e.currentTarget.checked })}
                    aria-label={t(`Import ${r.title}`, `Importer ${r.title}`)} className="mt-2 size-5" />
                  <div className="size-[72px] overflow-hidden rounded-lg bg-fog">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
                    {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center text-xs text-zinc-500">{r.blobs.length ? "" : t("No photo", "Sans photo")}</span>}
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
                      <span>{t(`${r.blobs.length} photo(s)`, `${r.blobs.length} photo(s)`)}</span>
                      {r.source === "pasted" ? (
                        <label className="cursor-pointer font-semibold text-rent underline">
                          {t("Add photos", "Ajouter des photos")}
                          <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { const f = e.currentTarget.files; if (f) update(r.id, { blobs: [...r.blobs, ...f].slice(0, 10) }); }} />
                        </label>
                      ) : null}
                      {r.removed ? <span className="text-warn">{t(`Contact details taken out (${r.removed})`, `Coordonnées retirées (${r.removed})`)}</span> : null}
                      {!r.likelyOwn ? <span>{t("Looks like something you bought or saved", "Semble être un achat ou un article enregistré")}</span> : null}
                      {r.status === "working" ? <span>{t("Saving…", "Enregistrement…")}</span> : null}
                      {done ? <Link href={`/sell/listings/${done.productId}?store=${organizationId}`} className="font-semibold text-kelp underline">{t("Draft saved: review and publish", "Brouillon enregistré : vérifier et publier")}</Link> : null}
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
