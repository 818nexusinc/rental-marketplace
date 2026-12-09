import { Suspense } from "react";
import { safeNext } from "@/lib/auth";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in" };

type SP = Promise<{ next?: string; error?: string }>;

async function Form({ searchParams }: { searchParams: SP }) {
  const { next, error } = await searchParams;
  return <SignInForm next={safeNext(next)} linkError={error === "link"} />;
}

export default function SignInPage(props: { searchParams: SP }) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Sign in</h1>
      <Suspense fallback={null}>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
