import { deleteListingAction } from "./actions";

/** Delete with a confirming second click (no browser pop-up). */
export function DeleteListing({ storeId, productId, view, fr, wide = false }: { storeId: string; productId: string; view?: string; fr: boolean; wide?: boolean }) {
  return (
    <details className="group relative">
      <summary className={`cursor-pointer list-none rounded-lg border border-danger/40 px-3 py-1.5 text-sm font-semibold text-danger hover:border-danger [&::-webkit-details-marker]:hidden ${wide ? "w-fit" : ""}`}>{fr ? "Supprimer" : "Delete"}</summary>
      <div className="absolute right-0 z-20 mt-2 flex w-72 flex-col gap-3 rounded-xl border border-line bg-white p-4 text-sm shadow-card">
        <p>{fr ? "Supprimer cette annonce pour de bon? Ses photos et sa description sont effacées et son lien cesse de fonctionner." : "Delete this listing for good? Its photos and description are erased and its link stops working."}</p>
        <form action={deleteListingAction} className="flex justify-end">
          <input type="hidden" name="organizationId" value={storeId} />
          <input type="hidden" name="productId" value={productId} />
          {view ? <input type="hidden" name="view" value={view} /> : null}
          <button type="submit" className="rounded-lg bg-danger px-3 py-1.5 font-semibold text-white">{fr ? "Supprimer définitivement" : "Delete for good"}</button>
        </form>
      </div>
    </details>
  );
}
