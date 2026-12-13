import { siteSettings, type Theme } from "@/modules/content/content";

// Small seasonal touch set by staff (Admin → Content): a thin ribbon under the header and an accent.
const THEMES: Record<Exclude<Theme, "none">, { from: string; to: string }> = {
  winter: { from: "#BFDBFE", to: "#E0F2FE" },
  spring: { from: "#BBF7D0", to: "#FEF9C3" },
  summer: { from: "#FDE68A", to: "#FECACA" },
  autumn: { from: "#FED7AA", to: "#FDE68A" },
  holiday: { from: "#FCA5A5", to: "#BBF7D0" },
};

export async function SeasonalTheme() {
  const { theme } = await siteSettings();
  if (theme === "none" || !THEMES[theme]) return null;
  const t = THEMES[theme];
  return <div aria-hidden="true" className="h-1.5 w-full" style={{ backgroundImage: `linear-gradient(90deg, ${t.from}, ${t.to}, ${t.from})` }} />;
}
