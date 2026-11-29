# milyenzo_ lab

Run `node build.mjs` to generate `dist/index.html`. Vercel uses the same build command and serves the request handler at `POST /api/gallery-request`.

Set these environment variables in the relevant Vercel environment:

- `RESEND_API_KEY` for the email service.
- `GALLERY_REQUEST_FROM` for an address authorized to send from that Resend account.
- `GALLERY_REQUEST_TO` to override the default recipient, `creators@liadesign.site`.

The request form sends the visitor's email as Reply-To and waits for provider acceptance before displaying its confirmation. To test end-to-end delivery, use a Vercel preview with a verified sender. Opening the HTML directly previews the form without email delivery.

Photo processing uses the bundled ONNX Runtime Web and U²-Net weights. The browser processes photos on the device. Third-party notices are included in the generated HTML.

## Orders with original photos

Connect a private Vercel Blob store to the same Vercel environment. Use the integration’s OIDC configuration with `BLOB_STORE_ID`, or supply a scoped `BLOB_READ_WRITE_TOKEN`.

The order endpoint stages original bytes and design previews in temporary private chunks and attaches them to one email. After the provider accepts the email, it attempts to delete the chunks. Unsent chunks have a one-day TTL. The checkout limits attachments to 24 MiB total to allow for email encoding. Photo stickers created in older drafts must be recreated if their original files were never stored.

The public Lab has no image download actions. Browser screenshots and inspection cannot be prevented for an image displayed to a visitor.
