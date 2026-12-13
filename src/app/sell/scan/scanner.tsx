"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { lookupCodeAction, type ScanMatch } from "./actions";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global { interface Window { BarcodeDetector?: new (o?: { formats?: string[] }) => Detector } }

export function Scanner({ organizationId, fr }: { organizationId: string; fr: boolean }) {
  const t = (en: string, f: string) => (fr ? f : en);
  const video = useRef<HTMLVideoElement>(null);
  const [supported] = useState(() => typeof window !== "undefined" && Boolean(window.BarcodeDetector));
  const [running, setRunning] = useState(false);
  const [code, setCode] = useState("");
  const [matches, setMatches] = useState<ScanMatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function lookup(value: string) {
    setCode(value);
    setMatches(await lookupCodeAction(organizationId, value));
  }

  useEffect(() => {
    if (!running || !window.BarcodeDetector) return;
    let stream: MediaStream | null = null;
    let stop = false;
    const detector = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "ean_13", "upc_a", "ean_8", "upc_e"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stop) {
          const found = await detector.detect(video.current).catch(() => []);
          if (found[0]?.rawValue) { stop = true; setRunning(false); void lookup(found[0].rawValue); break; }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setError(t("We couldn't open the camera. Allow camera access, or type the code.", "Impossible d'ouvrir la caméra. Autorisez l'accès ou tapez le code."));
        setRunning(false);
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((tr) => tr.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs per start/stop
  }, [running]);

  return (
    <div className="flex flex-col gap-4">
      {supported ? (
        running ? (
          <div className="flex flex-col gap-2">
            <video ref={video} muted playsInline className="aspect-video w-full max-w-xl rounded-xl bg-black object-cover" />
            <button type="button" onClick={() => setRunning(false)} className="w-fit rounded-lg border border-line px-4 py-2 font-semibold">{t("Stop", "Arrêter")}</button>
          </div>
        ) : <button type="button" onClick={() => { setError(null); setMatches(null); setRunning(true); }} className={`${buttonClass} w-fit`}>{t("Scan with the camera", "Scanner avec la caméra")}</button>
      ) : <p className="text-sm text-zinc-600">{t("This browser can't scan with the camera (try Chrome on Android). Type or paste the code instead; a USB scanner works here too.", "Ce navigateur ne peut pas scanner avec la caméra (essayez Chrome sur Android). Tapez ou collez le code; un lecteur USB fonctionne aussi ici.")}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void lookup(code); }} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-medium">{t("SKU, barcode or QR label link", "SKU, code-barres ou lien d'étiquette QR")}
          <input value={code} onChange={(e) => setCode(e.currentTarget.value)} autoFocus className={`${inputClass} w-72`} /></label>
        <button type="submit" className="rounded-lg border border-line px-4 py-2 font-semibold">{t("Find", "Trouver")}</button>
      </form>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      {matches ? (matches.length ? (
        <ul className="flex flex-col gap-2">
          {matches.map((m) => (
            <li key={m.productId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
              <span className="font-medium">{m.title}</span>
              <span className="flex gap-3">
                <Link href={`/sell/listings/${m.productId}?store=${organizationId}`} className="font-semibold text-rent underline">{t("Open listing", "Ouvrir l'annonce")}</Link>
                <Link href={`/sell/orders?store=${organizationId}`} className="font-semibold underline">{t("Orders (hand over / check in)", "Commandes (remise / retour)")}</Link>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-zinc-600">{t(`Nothing in your store matches “${code}”. Add the code on the listing first.`, `Rien dans votre boutique ne correspond à « ${code} ». Ajoutez d'abord le code à l'annonce.`)}</p>) : null}
    </div>
  );
}
