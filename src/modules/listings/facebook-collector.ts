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

  /** Listing ids from a page's links and its embedded data (Facebook changes which it uses). */
  var ID_KEYS = /"(?:listing_id|marketplace_listing_id|product_item_id|for_sale_item_id|target_listing_id|commerce_listing_id)":"?(\d{8,20})/g;
  var ID_TYPED = /"__typename":"(?:GroupCommerceProductItem|MarketplaceListing|MarketplaceProductItem|MarketplaceProductListing)","id":"(\d{8,20})"|"id":"(\d{8,20})","__typename":"(?:GroupCommerceProductItem|MarketplaceListing|MarketplaceProductItem|MarketplaceProductListing)"/g;
  function idsFrom(hrefs, html) {
    var ids = [], m, i;
    function add(x) { if (x && ids.indexOf(x) < 0) ids.push(x); }
    for (i = 0; i < hrefs.length; i++) {
      var h = String(hrefs[i] || "");
      m = h.match(/\/marketplace\/(?:item|selling\/item|you\/selling\/item|edit\/item)\/(\d{6,})|[?&](?:listing_id|item_id|product_id)=(\d{6,})|\/commerce\/listing\/(\d{6,})/);
      if (m) add(m[1] || m[2] || m[3]);
    }
    html = html || "";
    ID_KEYS.lastIndex = 0; while ((m = ID_KEYS.exec(html))) add(m[1]);
    ID_TYPED.lastIndex = 0; while ((m = ID_TYPED.exec(html))) add(m[1] || m[2]);
    return ids;
  }

  var PRICE = /(?:CA\s?)?\$\s?\d[\d,]*(?:\.\d{2})?|\d[\d\s,]*(?:,\d{2})?\s?\$|\b(?:Free|Gratuit)\b/i;
  var NOT_TITLE = /^(active|sold|vendu|pending|en attente|draft|brouillon|expired|expiré|in stock|out of stock|listed\b.*|publié\b.*|mark as (sold|available|pending)|marquer comme.*|share|partager|boost.*|promouvoir.*|renew.*|renouveler.*|relist.*|delete|supprimer|edit( listing)?|modifier.*|more|plus|see (details|more)|voir.*|\d[\d,.]*\s*(clicks?|views?|saves?|clics?|vues?)\b.*|.*\b(ago|il y a)\b.*|\d{1,2}\/\d{1,2}(\/\d{2,4})?)$/i;
  /** Title, price and whether it's sold, from the lines of text on one listing card. */
  function cardFromText(text) {
    var lines = String(text || "").split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
    var priceText = "", title = "", sold = false;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (/^(sold|vendu)(\s|·|$)/i.test(l)) { sold = true; continue; }
      var pm = l.match(PRICE);
      if (!priceText && pm && l.length <= pm[0].length + 12) { priceText = pm[0]; continue; }
      if (!title && l.length >= 2 && l.length <= 150 && /[A-Za-zÀ-ÿ]/.test(l) && !NOT_TITLE.test(l)) title = l;
    }
    var amount = null;
    if (/free|gratuit/i.test(priceText)) amount = 0;
    else if (priceText) { var n = priceText.replace(/[^\d.,]/g, "").replace(/,(\d{2})$/, ".$1").replace(/,/g, ""); amount = n ? Number(n) : null; }
    return { title: title, priceText: priceText, price: amount, sold: sold };
  }

  if (TEST) return { extractItem: extractItem, idsFrom: idsFrom, cardFromText: cardFromText };

  // ---- In the seller's Facebook tab ----
  var doc = document, box, line, stop = false;
  function ui(text, sub, details, actions) {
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
    var old = doc.getElementById("pluvo-copy"); if (old) old.remove();
    Array.prototype.forEach.call(box.querySelectorAll(".pluvo-act"), function (b) { b.remove(); });
    (actions || []).forEach(function (a) {
      var b = doc.createElement("button"); b.className = "pluvo-act"; b.textContent = a.label;
      b.style.cssText = "margin:12px 8px 0 0;padding:6px 12px;border-radius:999px;border:0;background:#fff;color:#0B2636;font-weight:700;cursor:pointer";
      b.onclick = a.run; box.appendChild(b);
    });
    if (details) {
      var c = doc.createElement("button"); c.id = "pluvo-copy"; c.textContent = "Copy details for Pluvo";
      c.style.cssText = "margin:12px 0 0 8px;padding:6px 12px;border-radius:999px;border:0;background:#22C55E;color:#0B2636;font-weight:700;cursor:pointer";
      c.onclick = function () {
        var txt = JSON.stringify(details);
        (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { c.textContent = "Copied: paste it to Pluvo support"; }, function () { window.prompt("Copy this and send it to Pluvo:", txt); });
      };
      box.appendChild(c);
    }
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function viewerId() { var m = doc.cookie.match(/(?:^|;\s*)c_user=(\d+)/); return m ? m[1] : ""; }
  /** Your own listing page shows buttons only the seller sees. */
  function ownerButtons(d) { d = d || doc; return /Mark as sold|Mark as available|Edit listing|Marquer comme vendu|Marquer comme disponible|Modifier l.annonce/i.test((d.body && d.body.innerText) || ""); }
  /** The page itself, or the inner panel Facebook scrolls the list in. */
  function scrollAll() {
    window.scrollTo(0, doc.body.scrollHeight);
    var best = null, most = 0;
    Array.prototype.forEach.call(doc.querySelectorAll("div"), function (d) {
      var extra = d.scrollHeight - d.clientHeight;
      if (extra > 200 && extra > most) { var oy = getComputedStyle(d).overflowY; if (oy === "auto" || oy === "scroll") { best = d; most = extra; } }
    });
    if (best) best.scrollTop = best.scrollHeight;
  }
  function bigFbImages(root) {
    return Array.prototype.filter.call(root.querySelectorAll("img"), function (img) {
      var src = img.currentSrc || img.src || "", r = img.getBoundingClientRect();
      return /\.fbcdn\.net\//.test(src) && r.width >= 60 && r.height >= 60;
    });
  }
  /** Last resort: the listing cards on screen (title, price, one photo; no description). */
  function cardElements() { return cardsOnPage().map(function (c) { return c.el; }); }
  function cardsOnPage() {
    var out = [], used = [];
    bigFbImages(doc).forEach(function (img) {
      var el = img, card = null;
      for (var up = 0; up < 10 && el.parentElement; up++) {
        el = el.parentElement;
        if (bigFbImages(el).length > 1) break;
        var txt = el.innerText || "";
        if (txt.length > 700) break;
        if (PRICE.test(txt) && /[A-Za-zÀ-ÿ]{3}/.test(txt)) { card = el; break; }
      }
      if (!card || used.indexOf(card) >= 0) return;
      used.push(card);
      var c = cardFromText(card.innerText);
      if (!c.title) return;
      var links = Array.prototype.map.call(card.querySelectorAll("a[href]"), function (a) { return a.getAttribute("href"); });
      var id = idsFrom(links, card.outerHTML.slice(0, 20000))[0] || "";
      out.push({ id: id, title: c.title, description: "", price: c.price, priceText: c.priceText, condition: null, conditionText: "",
        place: "", photos: [img.currentSrc || img.src], seller: "", sold: c.sold, viewerIsSeller: null, partial: true, el: card });
    });
    return out;
  }
  /** A small window that opens each listing like a person would, so Facebook sends the full page. */
  var reader = null;
  function openReader() {
    try { reader = window.open("about:blank", "pluvo-reader", "width=480,height=640,left=40,top=40"); } catch (e) { reader = null; }
    try { if (reader && reader.document) { reader.document.title = "Pluvo is reading your listing…"; } } catch (e) { reader = null; }
  }
  function domDetails(d, it) {
    // Photos as shown on the page (all of them), and the description text if the data didn't have it.
    var imgs = [];
    Array.prototype.forEach.call(d.querySelectorAll("img"), function (img) {
      var src = img.currentSrc || img.src || "", w = img.naturalWidth || img.width || 0;
      if (/\.fbcdn\.net\//.test(src) && w >= 200 && imgs.indexOf(src) < 0) imgs.push(src);
    });
    if (it.photos.length < imgs.length) it.photos = imgs.slice(0, 10);
    if (!it.description) {
      var best = "";
      Array.prototype.forEach.call(d.querySelectorAll("[dir=auto]"), function (el) {
        var t = (el.innerText || "").trim();
        if (t.length > best.length && t.length >= 30 && t.length <= 6000 && t !== it.title && !/^(send seller a message|hi, is this|seller information|today's picks)/i.test(t)) best = t;
      });
      it.description = best;
    }
    if (!it.title) { var h = d.querySelector("h1"); if (h) it.title = (h.innerText || "").trim(); }
    // Price, condition and place as shown on the page, when the data didn't carry them.
    var texts = Array.prototype.map.call(d.querySelectorAll("[dir=auto]"), function (el) { return (el.innerText || "").trim(); });
    if (it.price == null) {
      for (var i = 0; i < texts.length; i++) {
        if (/^(?:CA\s?)?\$\s?\d[\d,]*(?:\.\d{2})?$|^\d[\d\s,]*(?:,\d{2})?\s?\$$|^(?:Free|Gratuit)$/i.test(texts[i])) { var pc = cardFromText(texts[i]); it.price = pc.price; it.priceText = pc.priceText; break; }
      }
    }
    if (!it.condition) {
      var CM = { "new": "new", "neuf": "new", "used - like new": "like_new", "usagé - comme neuf": "like_new", "used - good": "good", "usagé - bon état": "good", "used - fair": "fair", "usagé - état passable": "fair" };
      for (var j = 0; j < texts.length; j++) { var key = texts[j].toLowerCase(); if (CM[key]) { it.condition = CM[key]; it.conditionText = texts[j]; break; } }
    }
    if (!it.place) {
      for (var q = 0; q < texts.length; q++) { var pm = texts[q].match(/^(?:listed|publié).*?\s(?:in|à)\s+(.+)$/i); if (pm) { it.place = pm[1]; break; } }
    }
    return it;
  }
  var lastRead = null;
  async function readListing(id) {
    var url = "/marketplace/item/" + id + "/";
    if (reader && !reader.closed) {
      try {
        reader.location.href = url;
        await wait(900);
        for (var t = 0; t < 24; t++) {
          var d = reader.document;
          if (d && d.readyState === "complete" && /\/marketplace\/item\//.test(reader.location.pathname)) {
            var html = d.documentElement.innerHTML;
            var it = extractItem(html, id);
            if (it.title || d.querySelector("h1")) {
              await wait(700); // let the photo carousel render
              it = domDetails(reader.document, extractItem(reader.document.documentElement.innerHTML, id));
              it.owner = ownerButtons(reader.document);
              lastRead = { via: "window", length: html.length, title: !!it.title, description: !!it.description, photos: it.photos.length, keys: keyCounts(html) };
              return it;
            }
          }
          await wait(500);
        }
      } catch (e) { /* the window was closed or blocked: read in the background instead */ }
    }
    var res = await fetch(url, { credentials: "include" });
    var body = await res.text();
    var got = extractItem(body, id);
    lastRead = { via: "fetch", status: res.status, length: body.length, title: !!got.title, description: !!got.description, photos: got.photos.length, keys: keyCounts(body) };
    return got;
  }
  function keyCounts(html) {
    var keys = {};
    ["listing_id", "marketplace_listing_title", "marketplace_listing_id", "GroupCommerceProductItem", "MarketplaceListing", "MarketplaceProductItem", "for_sale_item", "product_item", "listing_price", "redacted_description", "listing_photos", "og:title"].forEach(function (k) {
      keys[k] = (html.split(k).length - 1);
    });
    return keys;
  }
  /** Long numbers inside a card that might be its listing number (checked before use). */
  function cardCandidates(card) {
    var found = card.outerHTML.slice(0, 40000).match(/\d{13,20}/g) || [];
    var out = [];
    found.forEach(function (n) { if (out.indexOf(n) < 0) out.push(n); });
    return out.slice(0, 4);
  }
  function sameTitle(a, b) {
    var n = function (x) { return String(x || "").toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, " ").trim(); };
    a = n(a); b = n(b);
    return !!a && !!b && (a === b || a.indexOf(b) === 0 || b.indexOf(a) === 0);
  }
  /** What the page looks like, with no personal details: link shapes, field names and counts only. */
  function diagnostics(html) {
    var market = hrefs().filter(function (h) { return /marketplace|listing|commerce/.test(h || ""); });
    var keys = {};
    ["listing_id", "marketplace_listing_title", "marketplace_listing_id", "GroupCommerceProductItem", "MarketplaceListing", "MarketplaceProductItem", "for_sale_item", "product_item", "listing_price", "redacted_description"].forEach(function (k) {
      keys[k] = (html.split(k).length - 1);
    });
    return {
      v: 3, path: location.pathname.replace(/\d{5,}/g, "#"), links: hrefs().length, roleLinks: doc.querySelectorAll("[role=link]").length,
      marketLinks: market.length, samples: market.slice(0, 12).map(function (h) { return String(h).split("?")[0].replace(/\d{5,}/g, "#"); }),
      fbImages: bigFbImages(doc).length, cards: cardsOnPage().length, keys: keys, v3: true,
      cardShape: (function () {
        var c = cardElements()[0]; if (!c) return null;
        var attrs = {};
        Array.prototype.forEach.call(c.querySelectorAll("*"), function (el) { Array.prototype.forEach.call(el.attributes, function (a) { attrs[a.name] = (attrs[a.name] || 0) + 1; }); });
        return { links: c.querySelectorAll("a[href]").length, hrefs: Array.prototype.map.call(c.querySelectorAll("a[href]"), function (a) { return String(a.getAttribute("href")).split("?")[0].replace(/\d{5,}/g, "#"); }).slice(0, 6),
          roleLinks: c.querySelectorAll("[role=link]").length, longNumbers: (c.outerHTML.match(/\d{13,20}/g) || []).length, attributes: attrs };
      })(),
      lastRead: lastRead
    };
  }
  function hrefs() { return Array.prototype.map.call(doc.querySelectorAll("a[href]"), function (a) { return a.getAttribute("href"); }); }

  async function main() {
    if (!/(^|\.)facebook\.com$/.test(location.hostname)) {
      ui("Open Facebook first", "Go to Facebook Marketplace, open Your listings, then click this bookmark again.");
      return;
    }
    var path = location.pathname, single = path.match(/\/marketplace\/item\/(\d{6,})/);
    var onList = /\/marketplace\/you\//.test(path) || /\/marketplace\/selling/.test(path);
    if (!single && !onList) {
      ui("Open Your listings", "Taking you to your Marketplace listings. Click the bookmark again there.");
      await wait(1800);
      location.href = "https://www.facebook.com/marketplace/you/selling";
      return;
    }
    // Opened right away, while the click still counts (browsers block windows opened later).
    if (!single) openReader();

    function clean(it) { var o = {}; for (var k in it) if (k !== "el" && k !== "owner") o[k] = it[k]; return o; }
    function send(list) {
      if (reader && !reader.closed) try { reader.close(); } catch (e) {}
      ui("Sending " + list.length + " listing" + (list.length > 1 ? "s" : "") + " to Pluvo…", "Your tab opens Pluvo, where you check and import them.");
      setTimeout(function () {
        location.href = ORIGIN + "/import/facebook#" + encodeURIComponent(JSON.stringify({ v: 1, from: "facebook", at: Date.now(), items: list.map(clean) }));
      }, 600);
    }
    function askAboutCards(cards, why) {
      if (reader && !reader.closed) try { reader.close(); } catch (e) {}
      ui("Found " + cards.length + " listing" + (cards.length > 1 ? "s" : "") + ", but only their cards", why + " Import the cards (title, price, one photo) or send the details to Pluvo so we can read everything.",
        diagnostics(doc.documentElement.innerHTML), [{ label: "Import the cards anyway", run: function () { send(cards); } }]);
    }

    var ids = [];
    if (single) ids = [single[1]];
    else {
      ui("Finding your listings…", "Scrolling through Your listings so none are missed.");
      var seen = -1;
      for (var k = 0; k < 15 && !stop; k++) {
        ids = idsFrom(hrefs(), doc.documentElement.innerHTML);
        var count = ids.length + cardsOnPage().length;
        if (count === seen) break;
        seen = count;
        scrollAll();
        await wait(1200);
      }
      ids = idsFrom(hrefs(), doc.documentElement.innerHTML);
    }
    if (stop) return;

    var me = viewerId(), items = [], skipped = 0;
    function isMine(it) {
      return it.viewerIsSeller === true || (me && it.seller && it.seller === me) || it.owner === true
        || (it.viewerIsSeller !== false && (!it.seller || !me) && (!single || ownerButtons(doc)));
    }

    if (!ids.length && !single) {
      // No listing numbers in links or data: look inside each card, and check any candidate
      // by opening it and comparing the title, so a wrong number is never used.
      var cards = cardsOnPage().slice(0, MAX);
      if (!cards.length) {
        ui("No listings found here", "Open Marketplace → Your listings and wait for them to show. Still nothing? Copy the details below and send them to Pluvo.", diagnostics(doc.documentElement.innerHTML));
        return;
      }
      for (var c = 0; c < cards.length && !stop; c++) {
        ui("Matching listing " + (c + 1) + " of " + cards.length + "…", "Opening each one to get its description and photos. Keep this tab open.");
        var cands = cardCandidates(cards[c].el);
        for (var j = 0; j < cands.length && !stop; j++) {
          try {
            var got = await readListing(cands[j]);
            if (got.title && sameTitle(got.title, cards[c].title)) {
              if (got.price == null) { got.price = cards[c].price; got.priceText = cards[c].priceText; }
              if (!got.photos.length) got.photos = cards[c].photos;
              got.sold = got.sold || cards[c].sold;
              if (isMine(got)) items.push(got); else skipped++;
              cards[c].matched = true; break;
            }
          } catch (e) { /* try the next number */ }
          await wait(400);
        }
      }
      if (stop) return;
      if (!items.length) { askAboutCards(cards, "Facebook doesn't show their listing numbers here."); return; }
      // Cards that couldn't be matched still come along as cards.
      cards.forEach(function (x) { if (!x.matched) items.push(x); });
      send(items);
      return;
    }

    ids = ids.slice(0, MAX);
    for (var i = 0; i < ids.length && !stop; i++) {
      ui("Reading listing " + (i + 1) + " of " + ids.length + "…", "Descriptions, prices and photos. Keep this tab open.");
      try {
        var it = await readListing(ids[i]);
        if (!isMine(it)) skipped++;
        else if (it.title) items.push(it);
      } catch (e) { /* one listing that fails doesn't stop the rest */ }
      await wait(500 + Math.round(Math.random() * 500));
    }
    if (stop) return;
    if (!items.length && !skipped && !single) {
      var fallback = cardsOnPage().slice(0, MAX);
      if (fallback.length) { askAboutCards(fallback, "Their listing pages didn't open for reading."); return; }
    }
    if (!items.length) {
      ui(skipped ? "Only your own listings can be imported" : "We couldn't read those listings",
        skipped ? "Open Your listings (your own items) and try again." : "Copy the details below and send them to Pluvo, or use screenshots for now.",
        skipped ? null : diagnostics(doc.documentElement.innerHTML));
      return;
    }
    send(items);
  }
  main();
})`;

/** Bump when the collector changes: the code lives inside each seller's bookmark, so they re-add it. */
export const COLLECTOR_VERSION = 3;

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
  /** Read from the listing card only (no description, one photo). */
  partial?: boolean;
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
      partial: o.partial === true,
    }];
  });
}
