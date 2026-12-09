import { Suspense } from "react";
import { safeNext } from "@/lib/auth";
import { SignUpForm } from "./sign-up-form";

export const metadata = { title: "Create an account" };

async function Form({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <SignUpForm next={safeNext(next)} />;
}

export default function SignUpPage(props: { searchParams: Promise<{ next?: string }> }) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Create your account</h1>
      <p className="text-sm text-zinc-600">One account lets you rent, buy and sell.</p>
      <Suspense fallback={null}>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
