# Research: Shutterfly as the reference

Checked 2026-12-04 on shutterfly.com at phone size (375×812) and from their app page (shutterfly.com/global/mobile). The app itself was not installed, so app notes come from that page.

## What we measured on their phone site
| Thing | Shutterfly | What it means for us |
|---|---|---|
| Body text | 16px sans (Söhne), weight 400, warm near-black `rgb(36,31,22)` | 16px base text; ink is warm, not pure black |
| Big headings | 32px, very light weight (100) display font | One display style for section titles. Ours is the Manuscrita hand font |
| Card titles | 24px sans, weight 600 | Bold sans for product names |
| Buttons | Pills (fully round), 40px tall, 16px text, weight 500, padding 7×16 | Pill buttons, at least 44px tall on phones |
| Accent | One strong color (orange `rgb(240,83,35)`) only for DEALS and promo | One accent for "act now" things; everything else is calm |
| Background | Warm off-white `rgb(249,248,246)` sections with full-bleed images | Off-white paper, full-width photos, no frames on hero images |
| Header | Promo strip → logo + account + cart → search with rotating suggestions | Promo strip → logo + bag. Search isn't needed with ~5 products |

## Patterns to copy
1. **One promo strip** at the very top: offer, end date, "Details".
2. **Category row** under the header: short labels, horizontal scroll on phones.
3. **Product cards built the same way every time:** square image, badge on the image, title, price, one action.
4. **Verb-first buttons:** "Shop Cards", "Order Prints" → "Design your bottle", "Order a portrait".
5. **"Continue your latest project"** in menus → our "Continue your design" (the design is already saved in the browser).
6. **Trust lines:** "100% Happiness Guaranteed", "printed in the USA" → "Handmade by Mily", shipping time, "Questions? WhatsApp".
7. **App: upload first.** "Upload your photos. Make more with them." Photo stickers and portraits should start with "Choose photos", then show what can be made.

## Patterns to skip
- Mega-menus and search (too few products).
- Coupon codes and stacked discounts.
- Busy seasonal layouts, and a different promo on every banner.
- The cookie wall that covers half the screen on phones. We set no tracking cookies and don't need one.

## App-like on the phone (from the app pattern, applied to the web)
- Fixed bottom tab bar: Home · Shop · Studio · Bag · Help.
- Screens slide in; Bag and Order are full screens, not dialogs.
- Tools in bottom sheets with a drag handle; one fixed main action.
- Installable (PWA): standalone display, brand theme color, home-screen icon (`manifest.webmanifest` already has most of this).

## Our identity stays
Shutterfly is the reference for **structure** (layout, cards, flows), not for looks. The Lab keeps its lilac/violet palette, the Milyenzo Manuscrita hand font and the playful sticker feel. From Shutterfly's look we only take: warm ink instead of cold grey-purple text, calm surfaces, and a single accent color reserved for action.
