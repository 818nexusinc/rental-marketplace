/**
 * Pluvo brand marks (Brand Identity v1.0), drawn from the supplied logo and favicon. The letters are
 * outlines, not text, so they look the same on every device whatever fonts are installed.
 */
const WORD = "M115.7 85.3Q115.7 98.6 110.4 105.8Q105.1 113 95.4 113Q89.8 113 85.7 110.6Q81.6 108.1 79.4 103.6H79.1Q79.4 105.1 79.4 112.5V132.8H65.7V71.3Q65.7 63.9 65.3 59.2H78.6Q78.8 60 79 62.6Q79.2 65.2 79.2 67.8H79.4Q84 58 96.3 58Q105.5 58 110.6 65.1Q115.7 72.3 115.7 85.3ZM101.4 85.3Q101.4 67.6 90.5 67.6Q85 67.6 82.1 72.4Q79.2 77.1 79.2 85.7Q79.2 94.3 82.1 98.9Q85 103.6 90.4 103.6Q101.4 103.6 101.4 85.3Z M120.7 112V39.5H134.5V112Z M155.5 59.2V88.8Q155.5 102.7 164.8 102.7Q169.8 102.7 172.9 98.5Q175.9 94.2 175.9 87.5V59.2H189.6V100.2Q189.6 106.9 190 112H176.9Q176.4 105 176.4 101.5H176.1Q173.4 107.5 169.2 110.2Q164.9 113 159.1 113Q150.7 113 146.2 107.8Q141.7 102.7 141.7 92.7V59.2Z M226.3 112H209.9L191 59.2H205.5L214.7 88.7Q215.5 91.2 218.2 100.9Q218.7 98.9 220.2 93.9Q221.7 88.9 231.4 59.2H245.8Z M297.4 85.5Q297.4 98.4 290.3 105.7Q283.2 113 270.6 113Q258.2 113 251.2 105.7Q244.1 98.3 244.1 85.5Q244.1 72.8 251.2 65.5Q258.2 58.2 270.9 58.2Q283.8 58.2 290.6 65.2Q297.4 72.3 297.4 85.5ZM283.1 85.5Q283.1 76.1 280 71.9Q276.9 67.6 271.1 67.6Q258.6 67.6 258.6 85.5Q258.6 94.4 261.6 99Q264.7 103.6 270.4 103.6Q283.1 103.6 283.1 85.5Z";
const P = "M65.5 56.3Q65.5 67.6 61 73.7Q56.5 79.8 48.3 79.8Q43.5 79.8 40 77.8Q36.5 75.7 34.6 71.9H34.4Q34.6 73.1 34.6 79.4V96.6H23V44.4Q23 38.1 22.6 34.1H34Q34.2 34.8 34.3 37Q34.5 39.2 34.5 41.4H34.6Q38.6 33.1 49 33.1Q56.8 33.1 61.2 39.2Q65.5 45.2 65.5 56.3ZM53.3 56.3Q53.3 41.2 44.1 41.2Q39.4 41.2 36.9 45.3Q34.5 49.4 34.5 56.7Q34.5 63.9 36.9 67.9Q39.4 71.9 44 71.9Q53.3 71.9 53.3 56.3Z";

/** The full "pluvo" wordmark with its three rays and smile. `light` for use on dark backgrounds. */
export function PluvoLogo({ className = "h-9 w-auto", light = false, title }: { className?: string; light?: boolean; title?: string }) {
  return (
    <svg viewBox="58 4 272 162" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <path d={WORD} fill={light ? "#FFFFFF" : "#0B2636"} />
      <g strokeWidth="12" strokeLinecap="round">
        <path d="M266 28 L265 13" stroke={light ? "#2DD4BF" : "#0C7A7B"} />
        <path d="M287 30 L294 14" stroke="#22C55E" />
        <path d="M306 41 L320 30" stroke="#FACC15" />
      </g>
      <path d="M130 136 Q181 180 233 136" fill="none" stroke={light ? "#2DD4BF" : "#0C7A7B"} strokeWidth="9" strokeLinecap="round" />
    </svg>
  );
}

/** The square mark (the favicon's "p" with rays) on a navy tile. Decorative; pair it with the name. */
export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <rect width="100" height="100" rx="24" fill="#0B2636" />
      <path d={P} fill="#FFFFFF" transform="translate(4 4) scale(0.92)" />
      <g strokeLinecap="round" strokeWidth="7" transform="translate(4 4) scale(0.92)">
        <path d="M60 20 L60 9" stroke="#0C9DA6" />
        <path d="M73 22 L79 12" stroke="#22C55E" />
        <path d="M84 30 L94 23" stroke="#FACC15" />
      </g>
    </svg>
  );
}

/** The wordmark as a standalone SVG (share images, emails), as a data: URL. */
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="58 4 272 162"><path d="${WORD}" fill="#0B2636"/><g stroke-width="12" stroke-linecap="round"><path d="M266 28 L265 13" stroke="#0C7A7B"/><path d="M287 30 L294 14" stroke="#22C55E"/><path d="M306 41 L320 30" stroke="#FACC15"/></g><path d="M130 136 Q181 180 233 136" fill="none" stroke="#0C7A7B" stroke-width="9" stroke-linecap="round"/></svg>`;
export const LOGO_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}`;

/** Standalone SVG strings for the favicon and app icons. */
export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="24" fill="#0B2636"/><g transform="translate(4 4) scale(0.92)"><path d="${P}" fill="#FFFFFF"/><g stroke-linecap="round" stroke-width="7"><path d="M60 20 L60 9" stroke="#0C9DA6"/><path d="M73 22 L79 12" stroke="#22C55E"/><path d="M84 30 L94 23" stroke="#FACC15"/></g></g></svg>`;

/** The brand banner: navy band, slogan, and the teal, green and yellow waves. */
export function BrandBanner({ fr = false, className = "" }: { fr?: boolean; className?: string }) {
  return (
    <div className={`relative isolate overflow-hidden rounded-3xl bg-ink text-white ${className}`}>
      {/* Living waves: each layer is two identical periods wide and drifts by one period, so the loop
          is seamless. Speeds and directions differ for depth (keyframes in globals.css). */}
      <svg viewBox="0 0 360 140" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-[70%] w-full overflow-hidden">
        <g className="wave-bob" style={{ animationDuration: "7s" }}>
          <path className="wave" style={{ animationDuration: "22s" }} fill="#0C7A7B"
            d="M0 78 C60 44 120 44 180 78 S300 112 360 78 S480 44 540 78 S660 112 720 78 V140 H0Z" />
        </g>
        <g className="wave-bob" style={{ animationDuration: "9s", animationDelay: "-3s" }}>
          <path className="wave wave-reverse" style={{ animationDuration: "15s" }} fill="#22C55E"
            d="M0 104 C60 128 120 128 180 104 S300 80 360 104 S480 128 540 104 S660 80 720 104 V140 H0Z" />
        </g>
        <g className="wave-bob" style={{ animationDuration: "6s", animationDelay: "-1.5s" }}>
          <path className="wave" style={{ animationDuration: "11s" }} fill="#FACC15"
            d="M0 122 C60 106 120 106 180 122 S300 138 360 122 S480 106 540 122 S660 138 720 122 V140 H0Z" />
        </g>
      </svg>
      <div className="flex flex-col gap-1 px-6 pb-24 pt-7 sm:px-10 sm:pb-28 sm:pt-9">
        <p className="font-display text-2xl font-bold sm:text-3xl">{fr ? "Plus de possibilités." : "More possibilities."}</p>
        <p className="text-white/85 sm:text-lg">{fr ? "La valeur ne reste jamais immobile." : "Value never stands still."}</p>
      </div>
    </div>
  );
}
