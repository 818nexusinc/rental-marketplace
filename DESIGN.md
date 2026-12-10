# Design system: Marketplace

Approved by the founder on 2026-12-09 (replaces "Buoy and Tide", which read as too playful).
Prototype: https://claude.ai/artifact/HCy9aGFfLZRb1WB2vBQtJi

A calm, trustworthy multi-vendor marketplace in the family people already know: search always in
reach, the three ways to trade (Rent, Buy, Give away) always one tap away, real photos doing the
talking, and little else competing with them.

Tokens live in `src/app/globals.css` (`@theme`). Use the names, never raw hex values.

## Colour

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

- Home hero ("Three doors", `src/app/hero-cycle.tsx`): full-width, edge to edge under the header.
  One panel per way to trade; the open one is a wide window onto its photo with the h1, line and
  call to action, the other two fold into narrow doors with their name written up the side.
  Opening a door reveals its photo rather than stretching it. Turns advance every 7s, pause on
  hover or focus and stop once someone picks a door; arrows, swipes and clicks all work.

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
