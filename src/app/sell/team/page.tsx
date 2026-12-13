import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { getActiveStore } from "@/modules/vendors/service";
import { openInvitations, storeTeam } from "@/modules/vendors/team";
import { INVITABLE_ROLES, roleLabel, roleWhat } from "@/modules/vendors/team-roles";
import { inviteAction, removeAction, revokeAction, roleAction } from "./actions";

export const generateMetadata = localTitle("Team", "Équipe");

type SP = Promise<{ store?: string; notice?: string; link?: string }>;

const NOTICES: Record<string, [string, string]> = {
  invited: ["Invitation created. We've emailed it if email is switched on; you can also send the link yourself.", "Invitation créée. Nous l'avons envoyée par courriel si le courriel est activé; vous pouvez aussi envoyer le lien vous-même."],
  revoked: ["Invitation cancelled.", "Invitation annulée."],
  role_changed: ["Role changed.", "Rôle modifié."],
  removed: ["Removed from the team.", "Retiré de l'équipe."],
  invalid_email: ["Enter a valid email address.", "Entrez une adresse courriel valide."],
  already_member: ["That person is already on the team.", "Cette personne fait déjà partie de l'équipe."],
  too_many_invitations: ["You have 20 open invitations. Cancel some first.", "Vous avez 20 invitations en attente. Annulez-en d'abord."],
  team_full: ["A team can have up to 50 people.", "Une équipe peut compter jusqu'à 50 personnes."],
  role_not_allowed: ["Choose one of the roles listed. Ownership can't be handed over here.", "Choisissez un des rôles proposés. La propriété ne peut pas être transférée ici."],
  owner_stays: ["The owner can't be removed.", "Le propriétaire ne peut pas être retiré."],
  not_allowed: ["Only the store's owner can change the team.", "Seul le propriétaire de la boutique peut modifier l'équipe."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

const day = (iso: string, fr: boolean) => new Date(iso).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", timeZone: "America/Moncton" });

async function Team({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/team");
  const { store: storeId, notice, link } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const isOwner = store.role === "owner";
  const [team, invites] = await Promise.all([storeTeam(store.id), isOwner ? openInvitations(store.id) : Promise.resolve([])]);
  const safeLink = link && link.startsWith("http") && link.includes("/join/") ? link : null;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Team", "Équipe")}</h1>
        <p className="text-zinc-700">{t("People who help run this store. Each person signs in with their own account; nobody shares a password.",
          "Les personnes qui aident à gérer cette boutique. Chacune se connecte avec son propre compte; personne ne partage de mot de passe.")}</p>
      </header>

      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}
      {safeLink ? (
        <div className="flex flex-col gap-2 rounded-xl border border-kelp/30 bg-kelp-soft p-4 text-sm">
          <p className="font-medium">{t("Invitation link (works once, for that email address, for 14 days):", "Lien d'invitation (fonctionne une fois, pour cette adresse, pendant 14 jours) :")}</p>
          <input readOnly value={safeLink} className={`${inputClass} font-mono text-xs`} aria-label={t("Invitation link", "Lien d'invitation")} />
        </div>
      ) : null}

      <section aria-labelledby="members" className="flex flex-col gap-3">
        <h2 id="members" className="text-lg font-semibold">{t("Members", "Membres")} ({team.length})</h2>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {team.map((m) => (
            <li key={m.profile_id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div className="flex flex-col">
                <span className="font-medium">{m.display_name || t("(no name)", "(sans nom)")}{m.is_me ? t(" (you)", " (vous)") : ""}</span>
                <span className="text-zinc-600">{roleLabel(m.role, fr)} · {roleWhat(m.role, fr)}</span>
                {m.email ? <span className="text-zinc-500">{m.email}</span> : null}
              </div>
              {isOwner && m.role !== "owner" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <form action={roleAction} className="flex items-center gap-2">
                    <input type="hidden" name="organizationId" value={store.id} />
                    <input type="hidden" name="profileId" value={m.profile_id} />
                    <label className="sr-only" htmlFor={`role-${m.profile_id}`}>{t("Role", "Rôle")}</label>
                    <select id={`role-${m.profile_id}`} name="role" defaultValue={m.role} className={`${inputClass} w-auto`}>
                      {INVITABLE_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r, fr)}</option>)}
                    </select>
                    <button type="submit" className="rounded-lg border border-line-strong px-3 py-2 font-medium hover:border-ink">{t("Change", "Modifier")}</button>
                  </form>
                  <form action={removeAction}>
                    <input type="hidden" name="organizationId" value={store.id} />
                    <input type="hidden" name="profileId" value={m.profile_id} />
                    <button type="submit" className="rounded-lg px-3 py-2 font-medium text-danger hover:bg-danger-soft">{t("Remove", "Retirer")}</button>
                  </form>
                </div>
              ) : !isOwner && m.is_me ? (
                <form action={removeAction}>
                  <input type="hidden" name="organizationId" value={store.id} />
                  <input type="hidden" name="profileId" value={m.profile_id} />
                  <button type="submit" className="rounded-lg px-3 py-2 font-medium text-danger hover:bg-danger-soft">{t("Leave this store", "Quitter cette boutique")}</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {isOwner ? (
        <>
          <section aria-labelledby="invite" className="flex flex-col gap-3">
            <h2 id="invite" className="text-lg font-semibold">{t("Invite someone", "Inviter quelqu'un")}</h2>
            <form action={inviteAction} className="flex flex-col gap-3 rounded-xl border border-line p-4">
              <input type="hidden" name="organizationId" value={store.id} />
              <label className="flex flex-col gap-1 text-sm font-medium">{t("Their email", "Son courriel")}
                <input name="email" type="email" required maxLength={254} autoComplete="off" className={inputClass} />
              </label>
              <fieldset className="flex flex-col gap-2 text-sm">
                <legend className="mb-1 font-medium">{t("Role", "Rôle")}</legend>
                {INVITABLE_ROLES.map((r, i) => (
                  <label key={r} className="flex items-start gap-2">
                    <input type="radio" name="role" value={r} defaultChecked={i === 0} className="mt-1" />
                    <span><span className="font-medium">{roleLabel(r, fr)}</span> <span className="text-zinc-600">· {roleWhat(r, fr)}</span></span>
                  </label>
                ))}
              </fieldset>
              <button type="submit" className={`${buttonClass} self-start`}>{t("Send invitation", "Envoyer l'invitation")}</button>
            </form>
          </section>

          {invites.length ? (
            <section aria-labelledby="pending" className="flex flex-col gap-3">
              <h2 id="pending" className="text-lg font-semibold">{t("Waiting to accept", "En attente d'acceptation")}</h2>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                    <span><span className="font-medium">{i.email}</span> · {roleLabel(i.role, fr)} · {t("expires", "expire le")} {day(i.expires_at, fr)}</span>
                    <form action={revokeAction}>
                      <input type="hidden" name="organizationId" value={store.id} />
                      <input type="hidden" name="invitationId" value={i.id} />
                      <button type="submit" className="rounded-lg px-3 py-2 font-medium text-danger hover:bg-danger-soft">{t("Cancel", "Annuler")}</button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export default function TeamPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Team searchParams={searchParams} /></Suspense>
    </main>
  );
}
