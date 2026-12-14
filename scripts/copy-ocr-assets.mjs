// Copies the on-device text reader (tesseract.js) into public/ocr so the screenshot importer loads it
// from our own site: no third-party CDN, nothing about the user's screenshot leaves their device.
// Runs on install and before builds; public/ocr is git-ignored.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "ocr");
try {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "core"), { recursive: true });
  mkdirSync(join(out, "lang"), { recursive: true });
  const dist = join(dirname(require.resolve("tesseract.js/package.json")), "dist");
  cpSync(join(dist, "worker.min.js"), join(out, "worker.min.js"));
  const core = dirname(require.resolve("tesseract.js-core/package.json"));
  // Only the LSTM engines are used (OEM 1); the .wasm.js builds carry their wasm inline.
  for (const f of readdirSync(core)) if (/^tesseract-core.*-?lstm\.wasm\.js$|^tesseract-core-.*lstm\.js$|^tesseract-core-lstm\.js$/.test(f)) cpSync(join(core, f), join(out, "core", f));
  for (const lang of ["eng", "fra"]) {
    const src = join(dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`)), "4.0.0_best_int", `${lang}.traineddata.gz`);
    if (existsSync(src)) cpSync(src, join(out, "lang", `${lang}.traineddata.gz`));
  }
  console.log("copy-ocr-assets: ready in public/ocr");
} catch (e) {
  // Never block an install or build over this; the importer explains if the reader can't load.
  console.warn("copy-ocr-assets: skipped:", e instanceof Error ? e.message : e);
}
