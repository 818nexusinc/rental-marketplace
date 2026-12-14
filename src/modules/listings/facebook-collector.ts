/**
 * "Pluvo: import from Facebook": a bookmark the seller clicks while on Facebook Marketplace.
 *
 * It runs in the seller's own browser tab, signed in as themselves, and reads only their own
 * listings: no password, no Facebook account link, no server crawling Facebook. For each listing it
 * reads the listing page Facebook serves to that seller and takes the title, description, price,
 * condition, place and photo addresses. Then it takes the tab to Pluvo with the listings in the
 * address's #fragment, which never reaches any server; /import/facebook keeps them on the device
 * and hands them to the importer as drafts. Photos are copied server-side later, and only from
 * Facebook's image servers (*.fbcdn.net).
 *
 * The code is a plain-JavaScript string so it can live in a bookmark (bookmarks are exempt from
 * Facebook's script rules; anything they inject is not, so it injects nothing and parses with
 * regular expressions instead of DOMParser, which Facebook's Trusted Types would block).
 * Tests evaluate the same string with TEST = true to get the parsing helpers.
 */

export const COLLECTOR_JS = String.raw`(function (ORIGIN, TEST) {
  "use strict";
  var MAX = 60;

  function unjson(s) {
    try { return JSON.parse('"' + s + '"'); } catch (e) { return s; }
  }
  function pick(html, re) {
    var m = html.match(re);
    return m ? unjson(m[1]) : null;
  }
  function meta(html, prop) {
    var re = new RegExp('<meta[^>]+(?:property|name)="' + prop + '"[^>]+content="([^"]*)"', "i");
    var m = html.match(re);
    if (!m) { re = new RegExp('<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="' + prop + '"', "i"); m = html.match(re); }
    return m ? m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : null;
  }
  function photosFrom(html) {
    var out = [];
    var start = html.indexOf('"listing_photos"');
    var chunk = start >= 0 ? html.slice(start, start + 60000) : "";
    var end = chunk.indexOf("]");
    var depth = 0;
    // Take the listing_photos array (it holds objects; stop at its own closing bracket).
    if (start >= 0) {
      for (var i = chunk.indexOf("["); i >= 0 && i < chunk.length; i++) {
        var c = chunk[i];
        if (c === "[") depth++;
        else if (c === "]") { depth--; if (depth === 0) { end = i; break; } }
      }
      chunk = chunk.slice(0, end + 1);
    }
    var re = /"uri":"(https:[^"]+?)"/g, m;
    while ((m = re.exec(chunk)) && out.length < 10) {
      var u = unjson(m[1]);
      if (/\.fbcdn\.net\//.test(u) && out.indexOf(u) < 0) out.push(u);
    }
    if (!out.length) {
      var p = pick(html, /"primary_listing_photo":\{[^{}]*?"image":\{[^{}]*?"uri":"([^"]+)"/);
      if (p) out.push(p);
    }
    if (!out.length) { var og = meta(html, "og:image"); if (og && /\.fbcdn\.net\//.test(og)) out.push(og); }
    return out;
  }
  var CONDITIONS = { NEW: "new", USED_LIKE_NEW: "like_new", USED_GOOD: "good", USED_FAIR: "fair", REFURBISHED: "like_new" };

  /** Everything we can read about one listing from the page Facebook serves for it. */
  function extractItem(html, id) {
    var title = pick(html, /"marketplace_listing_title":"((?:[^"\\]|\\.)*)"/) || pick(html, /"base_marketplace_listing_title":"((?:[^"\\]|\\.)*)"/) || meta(html, "og:title");
    if (title) title = title.replace(/\s*\|\s*Facebook(?: Marketplace)?\s*$/i, "").replace(/^Marketplace\s*[-–]\s*/i, "");
    var description = pick(html, /"redacted_description":\{"text":"((?:[^"\\]|\\.)*)"/) || pick(html, /"description":\{"text":"((?:[^"\\]|\\.)*)"/) || meta(html, "og:description");
    var amount = pick(html, /"listing_price":\{[^{}]*?"amount":"([\d.]+)"/);
    var formatted = pick(html, /"listing_price":\{[^{}]*?"formatted_amount":"((?:[^"\\]|\\.)*)"/);
    var cond = pick(html, /"condition":"(NEW|USED_LIKE_NEW|USED_GOOD|USED_FAIR|REFURBISHED)"/);
    var condLabel = pick(html, /"attribute_name":"(?:Condition|État)","label":"((?:[^"\\]|\\.)*)"/);
    var place = pick(html, /"location_text":\{"text":"((?:[^"\\]|\\.)*)"/) || pick(html, /"reverse_geocode":\{[^{}]*?"city_page":\{[^{}]*?"display_name":"((?:[^"\\]|\\.)*)"/);
    var seller = pick(html, /"marketplace_listing_seller":\{[^{}]*?"id":"(\d+)"/) || pick(html, /"story_bucket_owner_id":"?(\d+)"?/);
    var sold = /"is_sold":true/.test(html);
    var viewerIsSeller = /"is_viewer_seller":true|"viewer_is_seller":true/.test(html) ? true : /"is_viewer_seller":false|"viewer_is_seller":false/.test(html) ? false : null;
    return {
      id: String(id || ""), title: title || "", description: description || "",
      price: amount != null ? Number(amount) : null, priceText: formatted || "",
      condition: cond ? CONDITIONS[cond] : null, conditionText: condLabel || "",
      place: place || "", photos: photosFrom(html), seller: seller || "", sold: sold, viewerIsSeller: viewerIsSeller
    };
  }

  /** Listing ids linked from a page (Your listings shows each of the seller's listings). */
  function idsFrom(hrefs, html) {
    var ids = [], m, i, re;
    for (i = 0; i < hrefs.length; i++) {
      m = String(hrefs[i]).match(/\/marketplace\/(?:item|selling\/item)\/(\d{6,})|[?&]listing_id=(\d{6,})/);
      if (m) { var x = m[1] || m[2]; if (ids.indexOf(x) < 0) ids.push(x); }
    }
    re = /"listing_id":"(\d{6,})"/g;
    while ((m = re.exec(html || ""))) if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
    return ids;
  }

  if (TEST) return { extractItem: extractItem, idsFrom: idsFrom };

  // ---- In the seller's Facebook tab ----
  var doc = document, box, line, stop = false;
  function ui(text, sub) {
    if (!box) {
      box = doc.createElement("div");
      box.style.cssText = "position:fixed;z-index:2147483647;right:20px;bottom:20px;width:320px;padding:18px 20px;border-radius:16px;background:#0B2636;color:#fff;font:15px/1.4 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35)";
      var h = doc.createElement("div"); h.textContent = "Pluvo"; h.style.cssText = "font-weight:800;font-size:18px;margin-bottom:6px;color:#22C55E";
      line = doc.createElement("div");
      var s = doc.createElement("div"); s.style.cssText = "margin-top:8px;font-size:13px;opacity:.8"; s.id = "pluvo-sub";
      var x = doc.createElement("button"); x.textContent = "Cancel"; x.style.cssText = "margin-top:12px;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.4);background:none;color:#fff;cursor:pointer";
      x.onclick = function () { stop = true; box.remove(); };
      box.appendChild(h); box.appendChild(line); box.appendChild(s); box.appendChild(x); doc.body.appendChild(box);
    }
    line.textContent = text;
    doc.getElementById("pluvo-sub").textContent = sub || "";
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function viewerId() { var m = doc.cookie.match(/(?:^|;\s*)c_user=(\d+)/); return m ? m[1] : ""; }
  /** Your own listing page shows buttons only the seller sees. */
  function ownerButtons() { return /Mark as sold|Mark as available|Edit listing|Marquer comme vendu|Marquer comme disponible|Modifier l.annonce/i.test(doc.body.innerText || ""); }
  function hrefs() { return Array.prototype.map.call(doc.querySelectorAll("a[href]"), function (a) { return a.getAttribute("href"); }); }

  async function main() {
    if (!/(^|\.)facebook\.com$/.test(location.hostname)) {
      ui("Open Facebook first", "Go to Facebook Marketplace, open Your listings, then click this bookmark again.");
      return;
    }
    var path = location.pathname, single = path.match(/\/marketplace\/item\/(\d{6,})/);
    var ids = [];
    if (single) ids = [single[1]];
    else if (/\/marketplace\/you\//.test(path) || /\/marketplace\/selling/.test(path)) {
      ui("Finding your listings…", "Scrolling through Your listings so none are missed.");
      var seen = -1;
      for (var k = 0; k < 15 && !stop; k++) {
        ids = idsFrom(hrefs(), doc.documentElement.innerHTML);
        if (ids.length === seen) break;
        seen = ids.length;
        window.scrollTo(0, doc.body.scrollHeight);
        await wait(1200);
      }
      ids = idsFrom(hrefs(), doc.documentElement.innerHTML);
    } else {
      ui("Open Your listings", "Taking you to your Marketplace listings. Click the bookmark again there.");
      await wait(1800);
      location.href = "https://www.facebook.com/marketplace/you/selling";
      return;
    }
    if (!ids.length) { ui("No listings found here", "Open Marketplace → Your listings, wait for them to show, then click the bookmark again."); return; }
    ids = ids.slice(0, MAX);

    var me = viewerId(), items = [], skipped = 0;
    for (var i = 0; i < ids.length && !stop; i++) {
      ui("Reading listing " + (i + 1) + " of " + ids.length + "…", "Descriptions, prices and photos. Keep this tab open.");
      try {
        var res = await fetch("/marketplace/item/" + ids[i] + "/", { credentials: "include" });
        var it = extractItem(await res.text(), ids[i]);
        var mine = it.viewerIsSeller === true || (me && it.seller && it.seller === me)
          || (it.viewerIsSeller !== false && (!it.seller || !me) && (!single || ownerButtons()));
        if (!mine) { skipped++; }
        else if (it.title) items.push(it);
      } catch (e) { /* one listing that fails doesn't stop the rest */ }
      await wait(700 + Math.round(Math.random() * 600));
    }
    if (stop) return;
    if (!items.length) { ui(skipped ? "Only your own listings can be imported" : "We couldn't read those listings", skipped ? "Open Your listings (your own items) and try again." : "Try again in a minute, or use screenshots on Pluvo."); return; }
    ui("Sending " + items.length + " listing" + (items.length > 1 ? "s" : "") + " to Pluvo…", "Your tab opens Pluvo, where you check and import them.");
    await wait(600);
    location.href = ORIGIN + "/import/facebook#" + encodeURIComponent(JSON.stringify({ v: 1, from: "facebook", at: Date.now(), items: items }));
  }
  main();
})`;

/** Where /import/facebook keeps arriving listings on the device until the importer opens them. */
export const FB_IMPORT_KEY = "pluvo-fb-import";

/** The javascript: address for the bookmark, pointing back to this site. */
export function bookmarkletHref(origin: string): string {
  const code = `${COLLECTOR_JS}(${JSON.stringify(origin.replace(/\/$/, ""))}, false)`;
  return `javascript:${encodeURIComponent(`void ${code};`)}`;
}

/** What Facebook sent for one listing, as the collector reports it. */
export interface CollectedListing {
  id: string; title: string; description: string;
  price: number | null; priceText: string;
  condition: "new" | "like_new" | "good" | "fair" | null; conditionText: string;
  place: string; photos: string[]; seller: string; sold: boolean; viewerIsSeller: boolean | null;
}

/** Only Facebook's photo servers, over https. Everything else is refused. */
export function isFacebookPhotoUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && /(^|\.)fbcdn\.net$/i.test(url.hostname) && !url.username && !url.password && (url.port === "" || url.port === "443");
  } catch {
    return false;
  }
}

/** Checks and trims what arrives from the collector (anyone can craft a link, so trust nothing). */
export function readCollected(raw: unknown): CollectedListing[] {
  if (!raw || typeof raw !== "object") return [];
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const conditions = new Set(["new", "like_new", "good", "fair"]);
  return items.slice(0, 100).flatMap((x): CollectedListing[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const title = str(o.title, 200).trim();
    if (!title) return [];
    const price = typeof o.price === "number" && Number.isFinite(o.price) && o.price >= 0 && o.price <= 100000 ? o.price : null;
    return [{
      id: str(o.id, 30).replace(/\D/g, ""), title, description: str(o.description, 6000),
      price, priceText: str(o.priceText, 40),
      condition: typeof o.condition === "string" && conditions.has(o.condition) ? (o.condition as CollectedListing["condition"]) : null,
      conditionText: str(o.conditionText, 60), place: str(o.place, 80),
      photos: (Array.isArray(o.photos) ? o.photos : []).filter((p): p is string => typeof p === "string" && p.length < 2000 && isFacebookPhotoUrl(p)).slice(0, 10),
      seller: str(o.seller, 30), sold: o.sold === true, viewerIsSeller: typeof o.viewerIsSeller === "boolean" ? o.viewerIsSeller : null,
    }];
  });
}
