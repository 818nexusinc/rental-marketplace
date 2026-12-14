"use client";

import Link from "next/link";
import { useActionState } from "react";
import { BotTrap } from "@/components/bot-trap";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { FormSteps } from "@/components/form-steps";
import { signUp, type AuthFormState } from "../actions";

export function SignUpForm({ next, fr }: { next: string; fr: boolean }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUp, {});
  if (state.message) return <FormMessage message={state.message} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="ui" value={fr ? "fr" : "en"} />
      <BotTrap fr={fr} />
      <FormMessage error={state.error} />
      <FormSteps compact fr={fr} errorFields={Object.keys(state.fieldErrors ?? {})}
        steps={[
          { title: fr ? "Vos coordonnées" : "Your details", hint: fr ? "Votre nom est montré aux boutiques quand vous commandez." : "Stores see your name when you order." },
          { title: fr ? "Dernière étape" : "Last step", hint: fr ? "Votre langue et les conditions du projet pilote." : "Your language and the pilot terms." },
        ]}
        submit={<button type="submit" className={buttonClass} disabled={pending}>
        {pending ? (fr ? "Création du compte…" : "Creating account…") : fr ? "Créer mon compte" : "Create account"}
      </button>}>
        <>
      <Field label={fr ? "Votre nom" : "Your name"} name="displayName" autoComplete="name" required error={state.fieldErrors?.displayName} />
      <Field label={fr ? "Courriel" : "Email"} name="email" type="email" autoComplete="email" required error={state.fieldErrors?.email} />
      <Field label={fr ? "Mot de passe" : "Password"} name="password" type="password" autoComplete="new-password" required minLength={10}
        error={state.fieldErrors?.password} hint={fr ? "Au moins 10 caractères." : "At least 10 characters."} />
        </>
        <>
      <div className="flex flex-col gap-1">
        <label htmlFor="locale" className="text-sm font-semibold text-ink">Language / Langue</label>
        <select id="locale" name="locale" className={inputClass} defaultValue={fr ? "fr-CA" : "en-CA"}>
          <option value="en-CA">English</option>
          <option value="fr-CA">Français</option>
        </select>
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4 text-sm text-zinc-700 has-[:checked]:border-rent has-[:checked]:bg-rent-soft">
        <input type="checkbox" name="terms" className="mt-1" required />
        <span>
          {fr
            ? "J'accepte les conditions d'utilisation du projet pilote et l'avis de confidentialité. Ce sont des ébauches en cours de révision juridique qui pourraient changer avant le lancement."
            : "I agree to the pilot terms of use and privacy notice. These are drafts under legal review and may change before launch."}
        </span>
      </label>
      {state.fieldErrors?.terms ? <p className="text-xs text-red-700">{state.fieldErrors.terms[0]}</p> : null}
        </>
      </FormSteps>
      <p className="text-center text-sm text-zinc-600">
        {fr ? "Vous avez déjà un compte? " : "Already have an account? "}
        <Link className="font-medium text-emerald-800 underline" href={`/sign-in?next=${encodeURIComponent(next)}`}>{fr ? "Connexion" : "Sign in"}</Link>
      </p>
    </form>
  );
}
