"use client";

import Link from "next/link";
import { useActionState } from "react";
import { BotTrap } from "@/components/bot-trap";
import { buttonClass, Field, FormMessage } from "@/components/form";
import { signIn, type AuthFormState } from "../actions";

export function SignInForm({ next, linkError, fr }: { next: string; linkError: boolean; fr: boolean }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signIn, {});
  const linkMsg = fr
    ? "Ce lien a expiré ou a déjà servi. Connectez-vous, ou créez votre compte de nouveau."
    : "That link has expired or was already used. Sign in, or create your account again.";
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="ui" value={fr ? "fr" : "en"} />
      <BotTrap fr={fr} />
      <FormMessage error={state.error ?? (linkError ? linkMsg : undefined)} />
      <Field label={fr ? "Courriel" : "Email"} name="email" type="email" autoComplete="email" required error={state.fieldErrors?.email} />
      <Field label={fr ? "Mot de passe" : "Password"} name="password" type="password" autoComplete="current-password" required error={state.fieldErrors?.password} />
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? (fr ? "Connexion…" : "Signing in…") : fr ? "Se connecter" : "Sign in"}
      </button>
      <p className="text-center text-sm text-zinc-600">
        {fr ? "Nouveau ici? " : "New here? "}
        <Link className="font-medium text-emerald-800 underline" href={`/sign-up?next=${encodeURIComponent(next)}`}>{fr ? "Créer un compte" : "Create an account"}</Link>
      </p>
    </form>
  );
}
