import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { MobileTabs } from "@/components/mobile-tabs";
import { siteUrl } from "@/lib/env";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { SeasonalTheme } from "@/components/seasonal-theme";

// One family for everything: clear at small sizes, firm in headings, full French accents.
const body = Instrument_Sans({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  // Absolute URLs for share previews (og:image) on every platform.
  metadataBase: new URL(siteUrl()),
  title: "Rental Marketplace (working name)",
  description: "Rent, buy or give away with verified people and local stores across New Brunswick.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-CA" className={`${body.variable} h-full antialiased`}>
      {/* Phones get a bottom tab bar; the padding keeps it from covering the footer. */}
      <body className="flex min-h-full flex-col pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
        <SiteHeader />
        <Suspense fallback={null}><SeasonalTheme /></Suspense>
        <JsonLd data={{ "@context": "https://schema.org", "@graph": [
          { "@type": "Organization", "@id": `${siteUrl()}#org`, name: "Rental Marketplace", url: siteUrl() },
          { "@type": "WebSite", url: siteUrl(), name: "Rental Marketplace", inLanguage: ["en-CA", "fr-CA"],
            potentialAction: { "@type": "SearchAction", target: `${siteUrl().replace(/\/$/, "")}/browse?q={search_term_string}`, "query-input": "required name=search_term_string" } },
        ] }} />
        <div className="site-main flex flex-1 flex-col">{children}</div>
        <SiteFooter />
        <MobileTabs />
      </body>
    </html>
  );
}
