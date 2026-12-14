# Design system: Pluvo

Pluvo Brand Identity v1.0, from the founder on 2026-12-13 (replaces the "Marketplace" working design).
Slogan: "More possibilities. Value never stands still." / « Plus de possibilités. La valeur ne reste jamais immobile. »

The same structure as before (search always in reach, the ways to trade one tap away, real photos
doing the talking), now in Pluvo's colours, type and logo.

Tokens live in `src/app/globals.css` (`@theme`). Use the names, never raw hex values.

## Logo and icons

- Wordmark: `PluvoLogo` in `src/components/brand-mark.tsx` ("pluvo", three rays in teal, green and
  yellow, teal smile). The letters are outlines (Liberation Sans Bold, metric-identical to the Arial
  in the supplied file), so it renders the same everywhere. Static copy: `public/images/pluvo-logo.svg`.
- Mark: `BrandMark`, the favicon "p" with its rays on a navy tile; phone header, favicon
  (`src/app/icon.svg`, `favicon.ico`) and app icon (`apple-icon.png`).
- Banner: `BrandBanner`, navy band with the slogan and the three waves (top of the footer).
- A logo uploaded in Staff › Site editor replaces the wordmark; with none, the Pluvo wordmark shows.

## Type

Headings (h1–h3, `.font-display`): Poppins 500–700. Body: Inter. Loaded with next/font.

## Colour

| Token | Value | Role |
| --- | --- | --- |
| `ink` | #0B2636 | Navy: text, dark buttons, dark panels |
| `fog` | #F1F5F9 | Cloud: quiet panels, footer, empty photo slots |
| `zinc-600` | #475569 | Slate: secondary text |
| `line` / `line-strong` | #E2E8F0 / #CBD5E1 | Hairlines, card and input borders |
| `rent` / `-dark` / `-soft` | #0C7A7B / #095F60 / #E0F3F0 | Rent; also links and the main action. Takes white text |
| `buy` / `-dark` / `-soft` | #22C55E / #15803D / #DCFCE7 | Buy. Bright fill takes navy text; `-dark` is the text colour |
| `give` / `-dark` / `-soft` | #FACC15 / #854D0E / #FEF9C3 | Give away. Navy text on the fill; `-dark` for words |
| `want` / `-dark` / `-soft` | #FF6B6B / #BE3434 / #FFE4E6 | Requests ("Wanted"). Navy text on the fill; `-dark` for words |
| `kelp` / `warn` / `danger` / `info` | #15803D / #854D0E / #B91C1C / #1D4ED8 | Success, warning, error, info |

Contrast rules (enforced in globals.css): `text-buy`, `text-give` and `text-want` render in the
`-dark` shade; `bg-buy|give|want` with `text-white` renders navy text; on Buy and Give pages the
accent buttons carry navy text.

Radii: 6 / 12 / 16 / 24 px (Tailwind `md`, `lg`–`xl`, `2xl`, `3xl`). Touch targets at least 44 px.
Motion: 150 ms fast, 250 ms normal.

## Previous working design (2026-12-09, superseded)


| Token | Value | Role |
| --- | --- | --- |
| `ink` | #18202B | Text, dark buttons, dark panels |
| `fog` | #F3F4F6 | Quiet panels, footer, empty photo slots |
| `line` / `line-strong` | #E2E5EA / #CFD4DC | Hairlines, card and input borders |
| `rent` | #1D4ED8 | Rent mark; also links and the main action (Search, Save) |
| `buy` | #C2410C | Buy mark |
| `give` | #0F766E | Give away mark |
| `kelp` | #0B7A55 | Verified, success, money in |
| `warn`, `danger` | #B45309, #B91C1C | Needs attention, errors |
| `*-soft` | light tints | Backgrounds behind the matching text colour |

The way an item is traded is shown with a small coloured square (`.mark .mark-rent|buy|give`)
next to its label, never by colouring whole cards.

## Type

Instrument Sans for everything. Headings bold with -0.02em tracking (h1 34-48px, h2 24-28px),
body 15-16px, labels 13-14px semibold. Prices bold, units regular grey.

## Shape and depth

Radius: 8px buttons and inputs (`rounded-lg`), 12px cards and photos (`rounded-xl`), 16px panels
and hero tiles (`rounded-2xl`). Borders are 1px `line`. Shadows only on floating things (menus,
sheets): `shadow-ink`; cards lift with `shadow-card` on hover.

## Layout

Content width 1280px (`max-w-7xl`) with 16/24/32px gutters. Header: logo, search (what + town),
account, "List an item"; under it the Rent / Buy / Give away row. Phones get a bottom tab bar
(Home, Browse, List, Orders, Account). Item grids: 2 columns on phones, 3 on tablets, 5 on desktop.

## Components

- Home hero (`src/app/hero-cycle.tsx`): one full-width photo, one headline, one white pill
  button, and the three words (Rent, Buy, Give away) on a hairline at the bottom. Choosing a word
  opens its photo as a circle growing out of that word (out of the swipe point on phones); the
  headline rises in word by word and the photo settles slowly. The hairline over the open word
  fills over 7s; turns pause on hover or focus and stop once someone chooses.
- Buttons: dark (`bg-ink`) for the main call to action on a page section, blue (`bg-rent`) for
  search and form submits, outlined (`border-line-strong`) for secondary.
- Listing card: square photo with the trade label on it, title (one line), seller and town with
  a blue verified seal, price.
- Forms: `inputClass` / `buttonClass` in `src/components/form.tsx`.

## Imagery

Real photos only. Marketing photos are from Unsplash (see `public/images/CREDITS.md`); listing
photos come from stores. No illustrations standing in for products.

## Motion

Quiet and useful: content eases in (`.enter`), photos zoom 4% on hover, menus and tabs fade.
Everything is switched off under `prefers-reduced-motion`.

## Bridge for older pages

Until each page is rebuilt, the end of `globals.css` turns the old thick ink outlines into
hairlines and the old bright fills into soft ones. Delete those rules once no page uses them.
