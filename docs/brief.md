# milyenzo_ lab: project brief

The decisions the rest of the work depends on. Items marked **Open** need Mily's answer.

## Who buys
- Mily's Instagram followers, mostly Venezuelan women in Florida and abroad.
- They arrive on a phone, from the link in bio, a story or a DM.
- Many will open the Lab once inside Instagram's in-app browser. It has to work there: no pop-ups, no new tabs needed until the WhatsApp step.

## What they buy
| Product | How it is made | Ordering |
|---|---|---|
| Custom bottle (Owala FreeSip 24 oz, Daybreak) | Customer designs it in the Studio with in-stock stickers | Bag → WhatsApp |
| Custom portraits | Mily makes them from the customer's photo | WhatsApp, with the photo |
| Illustration, strip and polaroid stickers | Made from the customer's photos, processed on the device | Bag → WhatsApp |

## What success means
1. Orders arriving on WhatsApp with everything Mily needs (design images, photos, quantities).
2. Share of visitors who reach the order step, measured once analytics exist (Phase 7).
3. Fewer back-and-forth messages per order. The price, stock and shipping are clear before the customer writes.

## Limits
- No access to the Vercel team, so stock lives in `stock.json` and is updated by hand. No numbered orders.
- Nothing AI runs on Mily's Mac. Portraits are made in the ChatGPT app.
- One codebase, no framework: `index.template` + `editor.css` + `app.js`, built by `build.mjs`.
- Pushing `main` publishes. Every push needs Mily's OK.

## Voice
Warm, short, a little playful. English first. Spanish phrases on stickers stay as they are.
The hand font (Milyenzo Manuscrita) is the brand signature. It is used for the logo and short accents, not for body text.

## Open
- [ ] **Prices** in USD for bottle, portrait, illustration, strip and polaroid (`shop-config.json` → `prices`). They show as "to be confirmed" until set.
- [ ] **Daybreak colors.** The body and lid colors in `model.js` are placeholders. A photo of the real bottle settles it.
- [ ] **Missing sticker art:** Snitch, Paletas de cocina, Marcha, and the size of the Venezuelan flag.
- [ ] **Shipping:** where Mily ships, how long it takes, the cost, and whether local pickup exists.
- [ ] **Promo** for the top strip, if any (for example "Free sticker with every bottle").
