import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Shantell_Sans, Unbounded } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { siteUrl } from "@/lib/env";

// Body: built for low-vision readers, with clear French accents.
const body = Atkinson_Hyperlegible_Next({
  variable: "--font-body",
  subsets: ["latin", "latin-ext"],
});

// Display: headings and prices.
const heading = Unbounded({
  variable: "--font-heading",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "700", "800"],
});

// Hand-lettered notes and stickers only (bouncy, informal axes).
const hand = Shantell_Sans({
  variable: "--font-hand-face",
  subsets: ["latin", "latin-ext"],
  axes: ["BNCE", "INFM"],
  preload: false,
});

export const metadata: Metadata = {
  // Absolute URLs for share previews (og:image) on every platform.
  metadataBase: new URL(siteUrl()),
  title: "Rental Marketplace (working name)",
  description: "Rent or buy from verified people and businesses across Canada.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-CA"
      className={`${body.variable} ${heading.variable} ${hand.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
