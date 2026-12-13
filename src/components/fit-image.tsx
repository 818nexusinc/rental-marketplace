/**
 * A listing photo shown whole, never cropped: the photo is fitted inside its frame and any space
 * left over is filled with a soft, blurred copy of itself, so tall and wide photos both look
 * right in an even grid. The browser downloads the image once for both layers.
 */
export function FitImage({ src, alt, className = "", imgClassName = "", loading = "lazy" }: {
  src: string; alt: string; className?: string; imgClassName?: string; loading?: "lazy" | "eager";
}) {
  return (
    <div className={`relative isolate overflow-hidden bg-fog ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized on upload */}
      <img src={src} alt="" aria-hidden="true" loading={loading} decoding="async"
        className="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-70 blur-2xl saturate-150" />
      {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public storage URL, already resized on upload */}
      <img src={src} alt={alt} loading={loading} decoding="async" className={`size-full object-contain ${imgClassName}`} />
    </div>
  );
}
