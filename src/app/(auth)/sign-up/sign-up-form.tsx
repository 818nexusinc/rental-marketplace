"use client";

import Link from "next/link";
import { useActionState } from "react";
import { buttonClass, Field, FormMessage } from "@/components/form";
import { signUp, type AuthFormState } from "../actions";

export function SignUpForm({ next, fr }: { next: string; fr: boolean }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUp, {});
  if (state.message) return <FormMessage message={state.message} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="ui" value={fr ? "fr" : "en"} />
      <FormMessage error={state.error} />
      <Field label={fr ? "Votre nom" : "Your name"} name="displayName" autoComplete="name" required error={state.fieldErrors?.displayName} />
      <Field label={fr ? "Courriel" : "Email"} name="email" type="email" autoComplete="email" required error={state.fieldErrors?.email} />
      <Field label={fr ? "Mot de passe" : "Password"} name="password" type="password" autoComplete="new-password" required minLength={10}
        error={state.fieldErrors?.password} hint={fr ? "Au moins 10 caractères." : "At least 10 characters."} />
      <div className="flex flex-col gap-1">
        <label htmlFor="locale" className="text-sm font-medium text-zinc-900">Language / Langue</label>
        <select id="locale" name="locale" className="rounded-lg border border-zinc-300 px-3 py-2 text-sm" defaultValue={fr ? "fr-CA" : "en-CA"}>
          <option value="en-CA">English</option>
          <option value="fr-CA">Français</option>
        </select>
      </div>
      <label className="flex items-start gap-2 text-sm text-zinc-700">
        <input type="checkbox" name="terms" className="mt-1" required />
        <span>
          {fr
            ? "J'accepte les conditions d'utilisation du projet pilote et l'avis de confidentialité. Ce sont des ébauches en cours de révision juridique qui pourraient changer avant le lancement."
            : "I agree to the pilot terms of use and privacy notice. These are drafts under legal review and may change before launch."}
        </span>
      </label>
      {state.fieldErrors?.terms ? <p className="text-xs text-red-700">{state.fieldErrors.terms[0]}</p> : null}
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? (fr ? "Création du compte…" : "Creating account…") : fr ? "Créer mon compte" : "Create account"}
      </button>
      <p className="text-center text-sm text-zinc-600">
        {fr ? "Vous avez déjà un compte? " : "Already have an account? "}
        <Link className="font-medium text-emerald-800 underline" href={`/sign-in?next=${encodeURIComponent(next)}`}>{fr ? "Connexion" : "Sign in"}</Link>
      </p>
    </form>
  );
}
