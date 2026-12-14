import { BrandMark, PluvoLogo } from "@/components/brand-mark";
import { publicStorageUrl } from "@/lib/supabase/public";
import type { Brand } from "@/modules/content/content";

/**
 * The site's logo: one uploaded in the Site editor, else the Pluvo wordmark (which already says
 * the name). `nameless` is the compact square mark for phones.
 */
export function SiteLogo({ brand, fr, size = "md", nameless = false }: { brand: Brand; fr: boolean; size?: "sm" | "md" | "lg"; nameless?: boolean }) {
  const name = fr ? brand.name_fr : brand.name_en;
  const h = size === "lg" ? "h-10" : size === "sm" ? "h-9" : "h-12";
  if (brand.logo_path) {
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element -- small logo from public storage */}
        <img src={publicStorageUrl(brand.logo_path, "site-assets")} alt={nameless || !brand.show_name ? name : ""} className={`${h} w-auto max-w-[11rem] object-contain`} />
        {!nameless && brand.show_name ? <span>{name}</span> : null}
      </>
    );
  }
  if (nameless) return <><BrandMark className={size === "lg" ? "h-10 w-10" : "h-8 w-8"} /><span className="sr-only">{name}</span></>;
  return <PluvoLogo className={`${h} w-auto`} title={name} />;
}
