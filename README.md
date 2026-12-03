# milyenzo_ lab

Run `node build.mjs` to generate `dist/index.html`. Vercel uses the same build command and serves the request handler at `POST /api/gallery-request`.

Set these environment variables in the relevant Vercel environment:

- `RESEND_API_KEY` for the email service.
- `GALLERY_REQUEST_FROM` for an address authorized to send from that Resend account.
- `GALLERY_REQUEST_TO` to override the default recipient, `creators@liadesign.site`.

The request form sends the visitor's email as Reply-To and waits for provider acceptance before displaying its confirmation. To test end-to-end delivery, use a Vercel preview with a verified sender. Opening the HTML directly previews the form without email delivery.

Photo processing uses the bundled ONNX Runtime Web and U²-Net weights. The browser processes photos on the device. Third-party notices are included in the generated HTML.

## Orders on WhatsApp and shared stock

Customers design a tumbler, see its price, and send the order. `POST /api/order` takes the stickers from shared stock, saves the order with a number, and returns a private link (`/api/order-view`) with the design previews and original photos. The customer then sends the prepared message to the studio on WhatsApp.

Before orders open:

1. Set `whatsapp` (with country code) and the USD prices in `shop-config.json`. `packs` lists the sticker packs offered in step 3 (customers choose 5, 8 or 10 phrases and icons, mark them in the gallery and the Lab places them); each is priced as `pack5`, `pack8`, `pack10` on top of `tumbler`. The app and the order API both read this file. Until `whatsapp` is set, orders are saved the same way and the customer sends them to @milyenzo_ in the Instagram chat; until prices are set, they show as “to be confirmed”.
2. Keep the Vercel Blob store connected. Stock (`milyenzo-data/stock.json`), order numbers, orders and order files are kept there privately. If Upstash Redis is ever connected (`KV_REST_API_URL`, `KV_REST_API_TOKEN`), stock and orders move to it and stock is taken atomically; with the Blob store, two orders in the same instant could both take the last copy.
3. Add `ADMIN_PASSWORD` in Vercel, then open `/admin.html` to load the stock. The first time, “Set every sticker to 1” gives a starting count to review and save.

Run the API tests with `npm test`.

## Before the shared store is connected

Until `/api/stock` can reach a store, the Lab shows the stock in `stock.json` (one entry per sticker size, `"84:2": 3` is three large suns) and orders skip the API: the customer copies the order to the Instagram chat (or WhatsApp, once set) and shares or saves the design images and original photos to send in the same chat. These orders get no number and do not lower the stock, so update `stock.json` and redeploy when stickers sell or new sheets are printed. Once the Blob store and `ADMIN_PASSWORD` are set, the shared stock and numbered orders take over without code changes.
