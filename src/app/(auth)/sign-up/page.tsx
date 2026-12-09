import { Suspense } from "react";
import { safeNext } from "@/lib/auth";
import { requestLocale } from "@/lib/locale";
import { SignUpForm } from "./sign-up-form";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Create an account", "Créer un compte");

type SP = Promise<{ next?: string; lang?: string }>;

async function Form({ searchParams }: { searchParams: SP }) {
  const { next, lang } = await searchParams;
  const fr = (await requestLocale(lang)) === "fr-CA";
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{fr ? "Créez votre compte" : "Create your account"}</h1>
      <p className="text-sm text-zinc-600">{fr ? "Un seul compte pour louer, acheter et vendre." : "One account lets you rent, buy and sell."}</p>
      <SignUpForm next={safeNext(next)} fr={fr} />
    </>
  );
}

export default function SignUpPage(props: { searchParams: SP }) {
  return (
    <Suspense fallback={null}>
      <Form searchParams={props.searchParams} />
    </Suspense>
  );
}
