# Design system: Buoy and Tide

Approved by the founder on 2026-12-09. Preview canvas: https://claude.ai/artifact/2TtXDgyisex4DFX9qRevur

The look comes from New Brunswick harbours. Lobster fishers paint their buoys in their own colour
bands so anyone can tell whose is whose. Here, rent, buy and give each own a colour, listings hang
like rental tags on a line, and the Fundy tide is the one big motion: colour bands roll in on load.

Tokens live in `src/app/globals.css` (`@theme`). Use the names, never raw hex values.

## Colour

| Token | Value | Role |
| --- | --- | --- |
| `ink` | #0B1F33 | Text, 2px outlines, hard shadows, dark sections |
| `fog` | #EEF3F6 | Page ground (zinc-50 is the lighter page tint), input fills, empty photo slots |
| `rent` | #1D4ED8 | Rent, links, primary buttons. White text on it |
| `buy` | #F25C2A | Buy. **Ink text only** (white fails contrast) |
| `give` | #FFC93C | Give away, highlights, selection. Ink text only |
| `kelp` | #0B7A55 | Verified, success, money in. White text on it |
| `*-soft` | rent #DCE6FF, buy #FFE1D6, give #FFF1C7, kelp #D5F2E6 | Mode backgrounds, open panels, badges |
| `focus` | #E5468F | Keyboard focus ring only (3px, 3px offset) |

Tailwind's `zinc` scale is re-pointed at cool harbour neutrals and `emerald` at the Fundy blue
scale, so older pages follow the brand. New code uses the brand names. Red and amber stay
Tailwind's own for errors and warnings.

Never say "insured" with kelp unless coverage is confirmed for that order (see AGENTS.md).

## Type

- Display: **Unbounded** 500/700/800 (`font-display`). h1 and h2 automatically; prices on cards and tags.
  h1 clamp(40px, 6.2vw, 74px), line-height 1.02. h2 24 to 36 px.
- Body: **Atkinson Hyperlegible Next** 400/600/700 (`font-sans`). Built for low-vision readers,
  clear French accents. Body 16 to 20 px, never under 14 px for small print.
- Hand: **Shantell Sans** with its bounce and informal axes (`.hand`), only for little notes and
  stickers ("go on, give them a swing", "Made in N.B."). Never for content people must read.
- Sentence case everywhere. No all-caps labels, no letter-spaced eyebrows.

## Shape and depth

- 2px `ink` outlines instead of soft shadows.
- Radius: inputs 16px (`rounded-2xl`), cards and panels 24 to 36px, buttons and chips full pills.
- One shadow: a hard ink drop, `shadow-ink` (6px) or `shadow-ink-sm` (4px), on primary actions and
  floating panels.
- Touch targets at least 44px (`min-h-11`).

## Motion

Motion answers people or marks arrival; it is never constant decoration except the hanging tags.

| Class | Use |
| --- | --- |
| `SwingLine` (`src/app/swing-line.tsx`) | Home hero: listings hang on a washing line as pendulums. A passing mouse pushes them, people can grab and fling them, a light breeze keeps them moving; a tap without dragging opens the listing. Pauses off screen |
| Buoy switch (`home-hero.tsx`) | Rent / Buy / Give are buoys bobbing (`bob`); the chosen one lifts and the hero repaints |
| Tide (`wave-drift`) | Two waves drift under the hero into the page |
| `sticker` | Stickers wiggle on hover |
| `hanging-tag` | CSS-only sway for tags outside the hero |
| `buoy-bands` / `<BuoyBands>` | Four colour bands roll in like the tide (footer, cards) |
| `animate-rise` | Content arriving: headline after a mode switch, form messages, opened panels |
| `press` | Buttons lift on hover, press down on tap |
| `lift` | Cards rise and tilt slightly on hover |
| `details > .reveal` | Accordion content rises in |

`prefers-reduced-motion: reduce` stops all of it (see the end of `globals.css`).

## Components

- Buttons: `buttonClass` in `src/components/form.tsx` (Fundy blue pill, ink outline, hard shadow).
  Secondary: white pill with ink outline. Disabled: no shadow, 60% opacity.
- Inputs: `inputClass` (16px text so phones don't zoom, 2px border turning ink on focus).
- Messages: `FormMessage` (kelp for success, red for errors, both rise in).
- Listing card: `src/components/listing-card.tsx`. Kind pill and colour band show rent / sale / free.
- Header: sticky, white, buoy mark + wordmark; phones get a `<details>` menu that works without JS.
- Footer: buoy bands, shop and sell links, HST note.

- Store signature: `src/components/store-buoy.tsx` gives every store its own three buoy colours from
  its handle (banner bands, and the buoy shown when a store has no logo).
- Listing photo morph: the card photo and the listing page's main photo share a `ViewTransition`
  name, so opening a listing grows the photo into place (browsers without support just navigate).
- Not found: `src/app/not-found.tsx`, a tag that fell off the line, in English and French.

## Icons and imagery

Inline stroke SVGs (2 to 2.5px, round joins) in `currentColor`. No emoji. Listing photos are the
only photography; empty slots show a fog tile with a camera outline. Example content is never
presented as real: where a mode has no listings, the hero shows categories instead.
