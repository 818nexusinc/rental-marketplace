import { redirect } from "next/navigation";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Give something away", "Donner un article");

/** Giving uses the same quick flow as everything else: photos, then one short screen. */
export default function GivePage() {
  redirect("/post?mode=give");
}
