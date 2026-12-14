"use client";

import type { Worker } from "tesseract.js";
import { findPhoto, listingFromWords, textWords, type OcrWord, type ScreenshotListing } from "@/modules/listings/screenshot-import";

/**
 * Reads Facebook listing screenshots on the person's device. The reader (tesseract.js) and its
 * English and French data are served from /ocr on our own site (scripts/copy-ocr-assets.mjs), so
 * screenshots never leave the device; only the drafts the person chooses to import are sent.
 */

let worker: Promise<Worker> | null = null;

/** Starts the reader once (about 4 MB the first time, then cached by the browser). */
function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    return createWorker(["eng", "fra"], OEM.LSTM_ONLY, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr/core",
      langPath: "/ocr/lang",
      workerBlobURL: false,
      gzip: true,
    });
  })().catch((e) => { worker = null; throw e; });
  return worker;
}

export async function stopReader() {
  const w = worker;
  worker = null;
  if (w) await (await w).terminate().catch(() => undefined);
}

/** Warm the reader up while the person is choosing files. */
export function prepareReader() {
  void getWorker().catch(() => undefined);
}

function canvasOf(img: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export interface ScreenshotResult { listing: ScreenshotListing | null; photo: Blob | null }

export async function readScreenshot(file: Blob): Promise<ScreenshotResult> {
  const img = await createImageBitmap(file);
  try {
    // Text is read from a copy up to 2600 px on its long side (phone screenshots stay full size).
    const page = canvasOf(img, 2600);
    const w = await getWorker();
    const { data } = await w.recognize(page, {}, { blocks: true });
    const words: OcrWord[] = [];
    let line = 0;
    for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
      for (const x of l.words) words.push({ text: x.text, conf: x.confidence, line, ...x.bbox });
      line++;
    }

    // The photo is found on a small copy (fast), then cut from the full-size page.
    const small = canvasOf(img, 400);
    const k = small.width / page.width;
    const pixels = small.getContext("2d")!.getImageData(0, 0, small.width, small.height);
    const boxes = textWords(words).map((x) => ({ x0: x.x0 * k, y0: x.y0 * k, x1: x.x1 * k, y1: x.y1 * k }));
    const found = findPhoto({ data: pixels.data, width: small.width, height: small.height, channels: 4 }, boxes);
    const photoBox = found ? { x0: found.x0 / k, y0: found.y0 / k, x1: found.x1 / k, y1: found.y1 / k } : null;

    let photo: Blob | null = null;
    if (photoBox) {
      const sx = img.width / page.width; // back to the original screenshot for the sharpest crop
      const crop = document.createElement("canvas");
      crop.width = Math.round((photoBox.x1 - photoBox.x0) * sx);
      crop.height = Math.round((photoBox.y1 - photoBox.y0) * sx);
      crop.getContext("2d")!.drawImage(img, photoBox.x0 * sx, photoBox.y0 * sx, crop.width, crop.height, 0, 0, crop.width, crop.height);
      photo = await new Promise((resolve) => crop.toBlob(resolve, "image/jpeg", 0.92));
    }
    return { listing: listingFromWords(words, photoBox), photo };
  } finally {
    img.close();
  }
}
