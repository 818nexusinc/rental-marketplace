"use client";

import { useRef, useState } from "react";
import { MAX_PHOTOS } from "@/modules/listings/schema";
import { uploadPhoto } from "./actions";

export interface Photo { path: string; url: string }

const MAX_EDGE = 1600;

/** Shrinks a photo in the browser (and fixes its rotation) so uploads stay fast and small. */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const toBlob = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
  // Older Safari can't encode WebP and silently returns PNG; use JPEG there instead.
  const webp = await toBlob("image/webp");
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await toBlob("image/jpeg");
  if (!jpeg) throw new Error("could not encode photo");
  return jpeg;
}

export function PhotoPicker(props: { organizationId: string; initial: Photo[]; error?: string[]; fr?: boolean }) {
  const fr = Boolean(props.fr);
  const t = (en: string, frText: string) => (fr ? frText : en);
  const [photos, setPhotos] = useState<Photo[]>(props.initial);
  const [busy, setBusy] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setMessage(null);
    const room = MAX_PHOTOS - photos.length;
    const chosen = [...files].slice(0, room);
    if (files.length > room) setMessage(fr ? `Vous pouvez ajouter jusqu'à ${MAX_PHOTOS} photos.` : `You can add up to ${MAX_PHOTOS} photos.`);
    setBusy((n) => n + chosen.length);
    for (const file of chosen) {
      try {
        const form = new FormData();
        form.set("organizationId", props.organizationId);
        form.set("photo", await preparePhoto(file));
        const result = await uploadPhoto(form);
        if (result.ok) setPhotos((p) => [...p, { path: result.path, url: result.url }]);
        else setMessage(result.error);
      } catch {
        setMessage(fr ? `Impossible de lire ${file.name}. Essayez une photo JPEG ou PNG.` : `We couldn't read ${file.name}. Try a JPEG or PNG photo.`);
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (input.current) input.current.value = "";
  }

  function move(i: number, to: number) {
    setPhotos((p) => {
      const next = [...p];
      const [item] = next.splice(i, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  const error = message ?? props.error?.[0];
  return (
    <fieldset className="flex flex-col gap-3" aria-describedby="photos-hint">
      <legend className="mb-1 font-semibold text-zinc-900">Photos</legend>
      <p id="photos-hint" className="text-sm text-zinc-600">
        {t("The first photo is the cover people see when you share the link. Clear, bright photos get more clicks.",
          "La première photo est la couverture que les gens voient quand vous partagez le lien. Les photos nettes et lumineuses attirent plus de clics.")}
      </p>
      {photos.map((p) => <input key={p.path} type="hidden" name="photoPaths" value={p.path} />)}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.path} className="flex flex-col gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL, already resized */}
            <img src={p.url} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
            <div className="flex justify-between text-xs">
              {i === 0 ? <span className="font-medium text-emerald-800">{t("Cover", "Couverture")}</span> : (
                <button type="button" onClick={() => move(i, 0)} className="text-zinc-700 underline">{t("Make cover", "Mettre en couverture")}</button>
              )}
              <button type="button" onClick={() => setPhotos((all) => all.filter((x) => x.path !== p.path))} className="text-red-700 underline">
                {t("Remove", "Retirer")}
              </button>
            </div>
          </li>
        ))}
        {photos.length < MAX_PHOTOS ? (
          <li>
            <label className="flex aspect-square w-full cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-zinc-300 text-sm text-zinc-600 hover:border-emerald-600">
              <span aria-hidden="true" className="text-2xl">+</span>
              <span>{busy ? (fr ? `Téléversement de ${busy}…` : `Uploading ${busy}…`) : t("Add photos", "Ajouter des photos")}</span>
              <input ref={input} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => add(e.target.files)} disabled={busy > 0} />
            </label>
          </li>
        ) : null}
      </ul>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </fieldset>
  );
}
