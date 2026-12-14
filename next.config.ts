import type { NextConfig } from "next";

/**
 * Security headers (privacy hardening, 2026-12-10). No nonces: they'd force every page to render
 * per request and don't work with partial prerendering (see the installed Next docs,
 * guides/content-security-policy.md), so inline scripts stay allowed and everything else is
 * limited to this site. The browser loads images from Supabase storage; Stripe and Connect
 * onboarding are navigations (allowed as form targets for no-JS submits). Vercel's preview
 * toolbar is allowed on preview deploys only.
 */
const isDev = process.env.NODE_ENV === "development";
const isPreview = process.env.VERCEL_ENV === "preview";
const vercelLive = isPreview ? " https://vercel.live" : "";
// Cloudflare Turnstile (anti-bot) is allowed only once its site key is set.
const turnstile = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? " https://challenges.cloudflare.com" : "";

function csp(frameAncestors: string): string {
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the on-device screenshot reader (public/ocr, WebAssembly) run; it doesn't allow eval().
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}${vercelLive}${turnstile}`,
    "worker-src 'self' blob:",
    `style-src 'self' 'unsafe-inline'${vercelLive}`,
    `img-src 'self' blob: data: https://*.supabase.co https://*.fbcdn.net https://tile.openstreetmap.org${vercelLive} https://vercel.com`, // fbcdn: previews of listings arriving from Facebook
    `font-src 'self'${vercelLive}`,
    `connect-src 'self'${isDev ? " ws: wss:" : ""}${isPreview ? " https://vercel.live wss://ws-us3.pusher.com" : ""}${turnstile}`,
    `frame-src 'self'${vercelLive}${turnstile}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com https://connect.stripe.com",
    `frame-ancestors ${frameAncestors}`,
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const common = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Location is asked for on purpose ("near me"); the camera only by this site, for scanning barcodes and QR labels.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // Old browsers' XSS auditors did more harm than good; modern ones use the CSP above.
  { key: "X-XSS-Protection", value: "0" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      // Everything except the listing embed may not be framed by other sites.
      { source: "/((?!embed/).*)", headers: [...common, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: csp("'none'") }] },
      // Listing cards are meant to be embedded on other people's sites.
      { source: "/embed/:path*", headers: [...common, { key: "Content-Security-Policy", value: csp("*") }] },
    ];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Listing photos are resized in the browser and sent one per request (at most 2.5 MB).
    serverActions: { bodySizeLimit: "3mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
