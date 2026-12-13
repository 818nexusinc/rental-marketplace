"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { guessCategory } from "@/modules/listings/facebook-import";
import type { PriceRange } from "@/modules/listings/price-hint";
import { draftListingAction, uploadPhoto } from "../sell/listings/actions";
import { preparePhoto } from "../sell/listings/photo-picker";
import { priceHintAction, publishQuickAction, startStoreAction, type QuickResult } from "./actions";

type Mode = "sell" | "rent" | "give";
type Condition = "new" | "like_new" | "good" | "fair";
type Step = "area" | "photos" | "writing" | "details" | "done";
interface Photo { path: string; url: string }
export interface CategoryChoice { slug: string; name: string }

const MAX = 10;
const MODES: { mode: Mode; en: string; fr: string; tone: string }[] = [
  { mode: "sell", en: "Sell", fr: "Vendre", tone: "bg-buy text-white" },
  { mode: "rent", en: "Rent out", fr: "Louer", tone: "bg-rent text-white" },
  { mode: "give", en: "Give away", fr: "Donner", tone: "bg-give text-white" },
];
const CONDITIONS: { c: Condition; en: string; fr: string }[] = [
  { c: "new", en: "New", fr: "Neuf" }, { c: "like_new", en: "Like new", fr: "Comme neuf" },
  { c: "good", en: "Good", fr: "Bon" }, { c: "fair", en: "Fair", fr: "Passable" },
];
const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-CA", { maximumFractionDigits: 0 })}`;

export function SnapAndPost(props: {
  organizationId: string | null; categories: CategoryChoice[]; assistant: boolean; fr: boolean; defaultMode?: Mode;
  forRequest?: { id: string; title: string; category: string | null } | null;
}) {
  const { fr, categories } = props;
  const t = (en: string, f: string) => (fr ? f : en);
  const [org, setOrg] = useState(props.organizationId);
  const [step, setStep] = useState<Step>(props.organizationId ? "photos" : "area");
  const [error, setError] = useState<string | null>(null);

  // area
  const [postal, setPostal] = useState("");
  const [town, setTown] = useState("");
  // photos
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(0);
  const [notes, setNotes] = useState("");
  // details
  const [forRequest, setForRequest] = useState(props.forRequest ?? null);
  const [title, setTitle] = useState(props.forRequest?.title ?? "");
  const [description, setDescription] = useState("");
  const requestCategory = categories.some((c) => c.slug === props.forRequest?.category) ? props.forRequest!.category! : null;
  const [category, setCategory] = useState(requestCategory ?? categories[0]?.slug ?? "");
  const [categoryTouched, setCategoryTouched] = useState(Boolean(requestCategory));
  const [condition, setCondition] = useState<Condition>("good");
  const [mode, setMode] = useState<Mode>(props.defaultMode ?? "sell");
  const [price, setPrice] = useState("");
  const [aiPrice, setAiPrice] = useState<{ sell: number | null; rent: number | null }>({ sell: null, rent: null });
  const [tips, setTips] = useState<string[]>([]);
  const [range, setRange] = useState<PriceRange | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Extract<QuickResult, { ok: true }> | null>(null);
  const [copied, setCopied] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  // Similar items nearby, for the chosen category and way.
  useEffect(() => {
    if (step !== "details" || mode === "give" || !category) return;
    let live = true;
    priceHintAction(category, mode).then((r) => { if (live) setRange(r); }).catch(() => { if (live) setRange(null); });
    return () => { live = false; };
  }, [step, category, mode]);

  async function startStore(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const r = await startStoreAction(postal, town);
    if (!r.ok) { setError(r.error); return; }
    setOrg(r.organizationId);
    setStep("photos");
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length || !org) return;
    setError(null);
    const chosen = [...files].slice(0, MAX - photos.length);
    setUploading((n) => n + chosen.length);
    for (const file of chosen) {
      try {
        const form = new FormData();
        form.set("organizationId", org);
        form.set("photo", await preparePhoto(file));
        const r = await uploadPhoto(form);
        if (r.ok) setPhotos((p) => [...p, { path: r.path, url: r.url }]);
        else setError(r.error);
      } catch {
        setError(t(`We couldn't read ${file.name}. Try a JPEG or PNG photo.`, `Impossible de lire ${file.name}. Essayez une photo JPEG ou PNG.`));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  async function toDetails() {
    if (!org) return;
    setError(null);
    if (!props.assistant || (photos.length === 0 && notes.trim().length < 3)) {
      if (!title && notes.trim()) setTitle(notes.trim().split(/\n|\.|,/)[0].slice(0, 80));
      setStep("details");
      return;
    }
    setStep("writing");
    try {
      const r = await draftListingAction(org, photos.map((p) => p.path), notes);
      if (r.ok) {
        const d = r.draft;
        setTitle(d.title);
        setDescription(d.description);
        if (categories.some((c) => c.slug === d.category)) { setCategory(d.category); setCategoryTouched(true); }
        setCondition(d.condition === "refurbished" ? "good" : (d.condition as Condition));
        const sell = d.suggested_sale_price_dollars;
        const rent = d.suggested_daily_rate_dollars;
        setAiPrice({ sell, rent });
        const nextMode: Mode = props.defaultMode ?? (sell == null && rent != null ? "rent" : "sell");
        setMode(nextMode);
        const p = nextMode === "rent" ? rent : nextMode === "sell" ? sell : null;
        if (p != null) setPrice(String(p));
        setTips(d.check_before_publishing);
      } else {
        setError(r.error);
      }
    } catch {
      setError(t("The assistant couldn't write this one. Fill in the title and price below.", "L'assistant n'a pas pu rédiger celle-ci. Remplissez le titre et le prix ci-dessous."));
    }
    setStep("details");
  }

  function chooseMode(next: Mode) {
    setMode(next);
    setFieldErrors((f) => ({ ...f, price: "", mode: "" }));
    const suggested = next === "rent" ? aiPrice.rent : next === "sell" ? aiPrice.sell : null;
    if (next !== "give" && suggested != null) setPrice(String(suggested));
    if (next === "give") setPrice("");
  }

  function onTitle(v: string) {
    setTitle(v);
    // Without the assistant, guess the category from the words until the person picks one.
    if (!categoryTouched && v.trim().length > 2) {
      const guess = guessCategory(description, categories[0]?.slug, v);
      if (categories.some((c) => c.slug === guess)) setCategory(guess);
    }
  }

  async function save(publish: boolean) {
    if (!org) return;
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      const r = await publishQuickAction({ organizationId: org, photoPaths: photos.map((p) => p.path), title, description, category, condition, mode, price, publish, requestId: forRequest?.id ?? null });
      if (r.ok) { setResult(r); setStep("done"); window.scrollTo({ top: 0 }); }
      else { setFieldErrors(r.fieldErrors ?? {}); if (r.error) setError(r.error); }
    } catch {
      setError(t("That didn't save. Please try again.", "Non enregistré. Veuillez réessayer."));
    }
    setSaving(false);
  }

  function reset() {
    setPhotos([]); setNotes(""); setTitle(""); setDescription(""); setPrice(""); setTips([]); setRange(null);
    setAiPrice({ sell: null, rent: null }); setCategoryTouched(false); setCondition("good"); setMode(props.defaultMode ?? "sell");
    setForRequest(null); setResult(null); setCopied(false); setError(null); setFieldErrors({}); setStep("photos");
  }

  const errorBox = error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null;

  if (step === "area") {
    return (
      <form onSubmit={startStore} className="enter flex flex-col gap-4 rounded-2xl border border-line p-5">
        <div>
          <h2 className="text-xl font-semibold">{t("Where's your stuff?", "Où sont vos articles?")}</h2>
          <p className="mt-1 text-sm text-zinc-600">{t("Just your area, so people nearby find it. Your street stays private.", "Seulement votre secteur, pour que les gens près de chez vous le trouvent. Votre rue reste privée.")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-medium">{t("Postal code", "Code postal")}
            <input value={postal} onChange={(e) => setPostal(e.currentTarget.value.toUpperCase())} autoComplete="postal-code" placeholder="E1B 2C3" maxLength={7} required className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">{t("Town", "Ville")}
            <input value={town} onChange={(e) => setTown(e.currentTarget.value)} autoComplete="address-level2" placeholder="Riverview" required className={inputClass} />
          </label>
        </div>
        {errorBox}
        <button type="submit" className={`${buttonClass} w-full sm:w-fit`}>{t("Continue", "Continuer")}</button>
      </form>
    );
  }

  if (step === "photos") {
    return (
      <div className="enter flex flex-col gap-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => camera.current?.click()} className="press flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl bg-ink p-6 text-white">
            <svg viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
            <span className="text-lg font-semibold">{t("Take photos", "Prendre des photos")}</span>
          </button>
          <button type="button" onClick={() => gallery.current?.click()} className="press flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-line p-6">
            <svg viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M4 17l5-4.5 4 3.5 3-2.5 4.5 3.5" /></svg>
            <span className="text-lg font-semibold">{t("Choose from your photos", "Choisir dans vos photos")}</span>
          </button>
          <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void addPhotos(e.currentTarget.files); e.currentTarget.value = ""; }} />
          <input ref={gallery} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void addPhotos(e.currentTarget.files); e.currentTarget.value = ""; }} />
        </div>

        {photos.length || uploading ? (
          <ul className="flex flex-wrap gap-2" aria-label={t("Your photos", "Vos photos")}>
            {photos.map((p, i) => (
              <li key={p.path} className="relative size-20 overflow-hidden rounded-xl bg-fog">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo */}
                <img src={p.url} alt={t(`Photo ${i + 1}`, `Photo ${i + 1}`)} className="size-full object-cover" />
                <button type="button" onClick={() => setPhotos((ps) => ps.filter((x) => x.path !== p.path))} aria-label={t("Remove photo", "Retirer la photo")}
                  className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-black/60 text-xs text-white">✕</button>
              </li>
            ))}
            {Array.from({ length: uploading }, (_, i) => <li key={`u${i}`} className="size-20 animate-pulse rounded-xl bg-fog" />)}
          </ul>
        ) : null}

        <label className="flex flex-col gap-1 text-sm font-medium">{t("Anything to add? (optional)", "Quelque chose à ajouter? (facultatif)")}
          <input value={notes} onChange={(e) => setNotes(e.currentTarget.value)} maxLength={300} className={inputClass}
            placeholder={t("e.g. barely used, comes with the case", "p. ex. presque neuf, avec l'étui")} />
        </label>
        {errorBox}
        <button type="button" onClick={() => void toDetails()} disabled={uploading > 0 || (photos.length === 0 && notes.trim().length < 3)}
          className={`${buttonClass} w-full disabled:opacity-50 sm:w-fit`}>
          {uploading ? t("Uploading…", "Téléversement…") : props.assistant ? t("Write my listing", "Rédiger mon annonce") : t("Continue", "Continuer")}
        </button>
        {props.assistant ? <p className="text-xs text-zinc-500">{t("We'll write the title, description and a price for you to check.", "Nous rédigeons le titre, la description et un prix à vérifier.")}</p> : null}
      </div>
    );
  }

  if (step === "writing") {
    return (
      <div className="enter flex flex-col gap-3 rounded-2xl border border-line p-6" role="status">
        <p className="font-semibold">{t("Writing your listing…", "Rédaction de votre annonce…")}</p>
        <div className="h-4 w-2/3 animate-pulse rounded bg-fog" />
        <div className="h-4 w-full animate-pulse rounded bg-fog" />
        <div className="h-4 w-5/6 animate-pulse rounded bg-fog" />
      </div>
    );
  }

  if (step === "done" && result) {
    const live = result.status === "published";
    const url = `${typeof window === "undefined" ? "" : window.location.origin}/l/${result.shareCode}`;
    return (
      <div className="enter flex flex-col gap-4 rounded-2xl border border-line p-6">
        <h2 className="text-2xl font-semibold">
          {result.status === "draft" ? t("Saved as a draft", "Enregistré en brouillon")
            : live ? t("It's live!", "C'est en ligne!") : t("Sent for a quick check", "Envoyé pour une vérification rapide")}
        </h2>
        <p className="text-zinc-600">
          {result.status === "draft" ? t("Only you can see it. Publish it from your listings when you're ready.", "Vous seul le voyez. Publiez-le depuis vos annonces quand vous êtes prêt.")
            : live ? t("People nearby can see it now. Share the link to find someone faster.", "Les gens près de chez vous peuvent le voir. Partagez le lien pour trouver quelqu'un plus vite.")
            : t("Items in this category are checked by our team first. We'll let you know.", "Les articles de cette catégorie sont d'abord vérifiés par notre équipe. Nous vous aviserons.")}
        </p>
        {live ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/l/${result.shareCode}`} className={buttonClass}>{t("See your listing", "Voir votre annonce")}</Link>
            <button type="button" className="press rounded-lg border border-line px-4 py-2 font-semibold"
              onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}>
              {copied ? t("Link copied", "Lien copié") : t("Copy link", "Copier le lien")}
            </button>
          </div>
        ) : null}
        {result.offered && forRequest ? (
          <p className="rounded-xl bg-give-soft p-3 text-sm text-give-dark">
            {t("Sent to the person who asked. ", "Envoyé à la personne qui a demandé. ")}
            <Link href={`/requests/${forRequest.id}`} className="font-semibold underline">{t("See the request", "Voir la demande")}</Link>
          </p>
        ) : forRequest && result.status === "pending_review" ? (
          <p className="rounded-xl bg-fog p-3 text-sm">{t("Once it's approved, offer it from the request page.", "Une fois approuvée, proposez-la depuis la page de la demande.")}</p>
        ) : null}
        {result.needsPayouts ? (
          <div className="rounded-xl bg-fog p-4 text-sm">
            <p className="font-semibold">{t("One more step to get paid", "Une étape de plus pour être payé")}</p>
            <p className="mt-1 text-zinc-600">{t("People can see your item now. To accept payments, set up payouts (about 5 minutes, with Stripe).", "Les gens voient déjà votre article. Pour accepter les paiements, configurez les versements (environ 5 minutes, avec Stripe).")}</p>
            <Link href={`/sell/payouts?store=${org}`} className="mt-2 inline-block font-semibold text-rent underline">{t("Set up payouts", "Configurer les versements")}</Link>
          </div>
        ) : null}
        <button type="button" onClick={reset} className="w-fit font-semibold text-rent underline">{t("Post another item", "Publier un autre article")}</button>
      </div>
    );
  }

  // details
  const suggested = mode === "rent" ? aiPrice.rent : mode === "sell" ? aiPrice.sell : null;
  return (
    <div className="enter flex flex-col gap-5">
      {photos.length ? (
        <ul className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
          {photos.map((p) => (
            <li key={p.path} className="size-20 shrink-0 overflow-hidden rounded-xl bg-fog">
              {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photo */}
              <img src={p.url} alt="" className="size-full object-cover" />
            </li>
          ))}
          <li className="shrink-0">
            <button type="button" onClick={() => gallery.current?.click()} className="flex size-20 items-center justify-center rounded-xl border border-dashed border-line text-2xl text-zinc-500" aria-label={t("Add photos", "Ajouter des photos")}>+</button>
            <input ref={gallery} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void addPhotos(e.currentTarget.files); e.currentTarget.value = ""; }} />
          </li>
        </ul>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t("What do you want to do?", "Que voulez-vous faire?")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {MODES.map((x) => (
            <button key={x.mode} type="button" aria-pressed={mode === x.mode} onClick={() => chooseMode(x.mode)}
              className={`press rounded-xl px-3 py-3 text-sm font-semibold ${mode === x.mode ? x.tone : "border border-line"}`}>{t(x.en, x.fr)}</button>
          ))}
        </div>
        {fieldErrors.mode ? <p className="text-sm text-red-700">{fieldErrors.mode}</p> : null}
      </fieldset>

      {mode !== "give" ? (
        <label className="flex flex-col gap-1 text-sm font-medium">
          {mode === "rent" ? t("Price per day", "Prix par jour") : t("Price", "Prix")}
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500">$</span>
            <input value={price} onChange={(e) => setPrice(e.currentTarget.value)} inputMode="decimal" className={`${inputClass} pl-7 text-lg`} aria-invalid={Boolean(fieldErrors.price)} />
          </div>
          <span className="flex flex-wrap gap-x-4 text-xs font-normal text-zinc-500">
            {suggested != null ? <span>{t(`Suggested: $${suggested}`, `Suggéré : ${suggested} $`)}</span> : null}
            {range ? <span>{t(`Similar items here: ${dollars(range.low)}–${dollars(range.high)}${mode === "rent" ? " a day" : ""}`, `Articles semblables ici : ${dollars(range.low)} à ${dollars(range.high)}${mode === "rent" ? " par jour" : ""}`)}</span> : null}
          </span>
          {fieldErrors.price ? <span className="text-sm text-red-700">{fieldErrors.price}</span> : null}
        </label>
      ) : <p className="rounded-xl bg-fog p-3 text-sm">{t("Free to a neighbour. They pick it up; no payment involved.", "Gratuit pour un voisin. Il passe le chercher; aucun paiement.")}</p>}

      <label className="flex flex-col gap-1 text-sm font-medium">{t("Title", "Titre")}
        <input value={title} onChange={(e) => onTitle(e.currentTarget.value)} maxLength={120} className={`${inputClass} text-lg`}
          placeholder={t("e.g. IKEA pine desk", "p. ex. Bureau en pin IKEA")} aria-invalid={Boolean(fieldErrors.title)} />
        {fieldErrors.title ? <span className="text-sm text-red-700">{fieldErrors.title}</span> : null}
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">{t("Category", "Catégorie")}
          <select value={category} onChange={(e) => { setCategory(e.currentTarget.value); setCategoryTouched(true); }} className={inputClass}>
            {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
          {fieldErrors.category ? <span className="text-sm text-red-700">{fieldErrors.category}</span> : null}
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">{t("Condition", "État")}</legend>
          <div className="flex flex-wrap gap-2">
            {CONDITIONS.map((x) => (
              <button key={x.c} type="button" aria-pressed={condition === x.c} onClick={() => setCondition(x.c)}
                className={`press rounded-full px-3 py-1.5 text-sm ${condition === x.c ? "bg-ink text-white" : "border border-line"}`}>{t(x.en, x.fr)}</button>
            ))}
          </div>
        </fieldset>
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium">{t("Description (optional)", "Description (facultatif)")}
        <textarea value={description} onChange={(e) => setDescription(e.currentTarget.value)} rows={4} maxLength={4000} className={inputClass} aria-invalid={Boolean(fieldErrors.description)} />
        {fieldErrors.description ? <span className="text-sm text-red-700">{fieldErrors.description}</span> : null}
      </label>

      {tips.length ? (
        <div className="rounded-xl bg-fog p-3 text-sm">
          <p className="font-semibold">{t("Worth checking", "À vérifier")}</p>
          <ul className="mt-1 list-disc pl-5 text-zinc-700">{tips.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      ) : null}
      {fieldErrors.photoPaths ? <p className="text-sm text-red-700">{fieldErrors.photoPaths}</p> : null}
      {errorBox}

      <div className="sticky bottom-20 z-10 flex flex-col gap-2 bg-white/90 py-2 backdrop-blur sm:static sm:flex-row sm:items-center sm:bg-transparent">
        <button type="button" onClick={() => void save(true)} disabled={saving || uploading > 0} className={`${buttonClass} w-full disabled:opacity-50 sm:w-fit`}>
          {saving ? t("Publishing…", "Publication…") : t("Publish", "Publier")}
        </button>
        <button type="button" onClick={() => void save(false)} disabled={saving} className="text-sm font-semibold text-zinc-600 underline">{t("Save as draft", "Enregistrer en brouillon")}</button>
      </div>
      <p className="text-xs text-zinc-500">{t("Phone numbers, emails and links aren't allowed; people message you in the app.", "Numéros, courriels et liens ne sont pas permis; les gens vous écrivent dans l'application.")}</p>
    </div>
  );
}
