"use client";

import { useRef, useState } from "react";
import { preparePhoto } from "../listings/photo-picker";
import { uploadInspectionPhoto } from "./actions";

/** Condition photos for one booking and stage: each photo is resized here, then sent on its own. */
export function InspectionUploader(props: { bookingId: string; stage: "customer_receipt" | "return"; label: string; initial: string[] }) {
  const [urls, setUrls] = useState<string[]>(props.initial);
  const [busy, setBusy] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setMessage(null);
    const chosen = [...files];
    setBusy((n) => n + chosen.length);
    for (const file of chosen) {
      try {
        const form = new FormData();
        form.set("bookingId", props.bookingId);
        form.set("stage", props.stage);
        form.set("photo", await preparePhoto(file));
        const r = await uploadInspectionPhoto(form);
        if (r.ok) setUrls((u) => [...u, r.url]);
        else setMessage(r.error);
      } catch {
        setMessage(`We couldn't read ${file.name}. Try a JPEG or PNG photo.`);
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-zinc-50 p-3 text-sm">
      <span className="font-medium text-zinc-900">{props.label}</span>
      {urls.length ? (
        <ul className="flex flex-wrap gap-2">
          {urls.map((u, i) => (
            <li key={i}>
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from private storage */}
              <a href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Condition photo ${i + 1}`} className="h-16 w-16 rounded object-cover" /></a>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="w-fit cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-900 hover:bg-zinc-50">
        {busy ? `Uploading ${busy}…` : urls.length ? "Add more photos" : "Add photos"}
        <input ref={input} type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => add(e.target.files)} />
      </label>
      <p className="text-xs text-zinc-500">Photograph every side and any existing marks. Photos are kept as evidence and can&apos;t be deleted.</p>
      {message ? <p role="alert" className="text-xs text-red-700">{message}</p> : null}
    </div>
  );
}
