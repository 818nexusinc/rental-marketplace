import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { MobileTabs } from "@/components/mobile-tabs";
import { siteUrl } from "@/lib/env";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { SeasonalTheme } from "@/components/seasonal-theme";

// Pluvo brand type: Inter for reading, Poppins for headings. Both carry full French accents.
const body = Inter({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
});
const heading = Poppins({
  variable: "--font-heading",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  // Absolute URLs for share previews (og:image) on every platform.
  metadataBase: new URL(siteUrl()),
  title: { default: "Pluvo | Rent, Buy & Give Away Locally in New Brunswick", template: "%s · Pluvo" },
  description: "Pluvo: rent, buy, give away or ask for things with verified people and local stores across New Brunswick. More possibilities.",
  applicationName: "Pluvo",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-CA" className={`${body.variable} ${heading.variable} h-full antialiased`}>
      {/* Phones get a bottom tab bar; the padding keeps it from covering the footer. */}
      <body className="flex min-h-full flex-col pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
        <SiteHeader />
        <Suspense fallback={null}><SeasonalTheme /></Suspense>
        <JsonLd data={{ "@context": "https://schema.org", "@graph": [
          { "@type": "Organization", "@id": `${siteUrl()}#org`, name: "Pluvo", url: siteUrl(), logo: `${siteUrl()}/images/pluvo-logo.svg`, slogan: "More possibilities." },
          { "@type": "WebSite", url: siteUrl(), name: "Pluvo", inLanguage: ["en-CA", "fr-CA"],
            potentialAction: { "@type": "SearchAction", target: `${siteUrl().replace(/\/$/, "")}/browse?q={search_term_string}`, "query-input": "required name=search_term_string" } },
        ] }} />
        <div className="site-main flex flex-1 flex-col">{children}</div>
        <SiteFooter />
        <MobileTabs />
      </body>
    </html>
  );
}
