import { Suspense } from "react";
import { safeNext } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { SignInForm } from "./sign-in-form";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Sign in", "Connexion");

type SP = Promise<{ next?: string; error?: string; lang?: string }>;

async function Form({ searchParams }: { searchParams: SP }) {
  const { next, error, lang } = await searchParams;
  const fr = (await requestLocale(lang)) === "fr-CA";
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{fr ? "Connexion" : "Sign in"}</h1>
      <SignInForm next={safeNext(next)} linkError={error === "link"} fr={fr} />
    </>
  );
}

export default function SignInPage(props: { searchParams: SP }) {
  return (
    <Suspense fallback={null}>
      <Form searchParams={props.searchParams} />
    </Suspense>
  );
}
