import { PluvoLogo } from "@/components/brand-mark";
import { publicStorageUrl } from "@/lib/supabase/public";
import type { Brand } from "@/modules/content/content";

/** Height of the logo in each spot. The logo already carries the name, so no text is shown beside it. */
const HEIGHT = {
  sm: "h-10", // footer
  md: "h-14", // site editor previews
  lg: "h-12", // phone and tablet header
  xl: "h-16", // desktop header
} as const;

/** The site's logo: the one uploaded under Logo and branding, else the built-in Pluvo wordmark. */
export function SiteLogo({ brand, fr, size = "md" }: { brand: Brand; fr: boolean; size?: keyof typeof HEIGHT; nameless?: boolean }) {
  const name = fr ? brand.name_fr : brand.name_en;
  const h = HEIGHT[size];
  if (brand.logo_path) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small logo from public storage
      <img src={publicStorageUrl(brand.logo_path, "site-assets")} alt={name} className={`${h} w-auto max-w-[15rem] object-contain object-left`} />
    );
  }
  return <PluvoLogo className={`${h} w-auto`} title={name} />;
}
