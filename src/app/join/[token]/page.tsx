import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { previewInvitation } from "@/modules/vendors/team";
import { roleLabel, roleWhat } from "@/modules/vendors/team-roles";
import { acceptAction } from "./actions";

export const metadata = { title: "Join a store", robots: { index: false } };

type P = Promise<{ token: string }>;
type SP = Promise<{ error?: string }>;

async function Join({ params, searchParams }: { params: P; searchParams: SP }) {
  const { token } = await params;
  if (!/^[0-9a-f]{48}$/.test(token)) notFound();
  const user = await requireUser(`/join/${token}`);
  const { error } = await searchParams;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const inv = await previewInvitation(token);
  if (!inv) notFound();

  if (inv.status !== "open") {
    return <p className="text-zinc-700">{t("This invitation is no longer valid. Ask the store's owner to send a new one.", "Cette invitation n'est plus valide. Demandez au propriétaire de la boutique d'en envoyer une nouvelle.")}</p>;
  }
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t(`Join ${inv.store_name}`, `Rejoindre ${inv.store_name}`)}</h1>
      <p className="text-zinc-700">{t("You've been invited as", "Vous êtes invité comme")} <span className="font-medium">{roleLabel(inv.role, fr)}</span>: {roleWhat(inv.role, fr)}</p>
      {!inv.email_matches ? (
        <p role="alert" className="rounded-lg bg-warn-soft p-3 text-sm text-warn">
          {t(`This invitation was sent to a different email than the one you're signed in with${user.emailConfirmed ? "" : ", or your email isn't confirmed yet"}. Sign in with the invited address to accept.`,
            `Cette invitation a été envoyée à un autre courriel que celui de votre compte${user.emailConfirmed ? "" : ", ou votre courriel n'est pas encore confirmé"}. Connectez-vous avec l'adresse invitée pour accepter.`)}
        </p>
      ) : (
        <form action={acceptAction} className="flex flex-col gap-3">
          <input type="hidden" name="token" value={token} />
          {error ? <p role="alert" className="text-sm text-danger">{t("That didn't work. The invitation may have just expired.", "Cela n'a pas fonctionné. L'invitation vient peut-être d'expirer.")}</p> : null}
          <button type="submit" className={`${buttonClass} self-start`}>{t("Accept and join", "Accepter et rejoindre")}</button>
        </form>
      )}
      <p className="text-sm"><Link href="/" className="underline">{t("Not now", "Pas maintenant")}</Link></p>
    </div>
  );
}

export default function JoinPage({ params, searchParams }: { params: P; searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-xl px-6 py-14">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Join params={params} searchParams={searchParams} /></Suspense>
    </main>
  );
}
