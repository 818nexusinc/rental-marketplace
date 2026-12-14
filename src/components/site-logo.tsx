import { BrandMark } from "@/components/brand-mark";
import { publicStorageUrl } from "@/lib/supabase/public";
import type { Brand } from "@/modules/content/content";

/** The site's logo from the Site editor, or the built-in mark, with the site name when wanted. */
export function SiteLogo({ brand, fr, size = "md", nameless = false }: { brand: Brand; fr: boolean; size?: "sm" | "md" | "lg"; nameless?: boolean }) {
  const name = fr ? brand.name_fr : brand.name_en;
  const h = size === "lg" ? "h-10" : size === "sm" ? "h-7" : "h-8";
  return (
    <>
      {brand.logo_path ? (
        // eslint-disable-next-line @next/next/no-img-element -- small logo from public storage
        <img src={publicStorageUrl(brand.logo_path, "site-assets")} alt={nameless || !brand.show_name ? name : ""} className={`${h} w-auto max-w-[11rem] object-contain`} />
      ) : (
        <BrandMark className={`${h} ${size === "lg" ? "w-10" : size === "sm" ? "w-7" : "w-8"}`} />
      )}
      {!nameless && (brand.show_name || !brand.logo_path) ? <span>{name}</span> : null}
      {nameless && !brand.logo_path ? <span className="sr-only">{name}</span> : null}
    </>
  );
}
