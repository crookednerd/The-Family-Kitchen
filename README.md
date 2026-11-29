# The Family Kitchen

A mobile-first family cookbook. Source: https://github.com/crookednerd/The-Family-Kitchen. Cloudflare application: https://family-kitchen.crystal-jepsen.workers.dev (release verification recorded in `docs/HANDOFF.md`).

## Run and verify

- `npm run dev` serves `public/` at http://localhost:5173. URL importing and Drive archiving require the deployed Worker.
- `npm test` checks structured imports, unsafe URL rejection and exact preservation of the original recipe rows.
- `tests/permissions.sql` is a transactional hosted-database test: member saves, private-list isolation, rating aggregation, archive queuing, anonymous write denial, and isolation from Stream North. All test rows roll back.
- There is no application build step. HTML, CSS and JavaScript are served directly. Pinned browser dependencies: Supabase JS 2.86.0, Tesseract.js 6.0.1 and PDF.js 5.4.449, delivered by jsDelivr. Fonts: Lora and Nunito Sans through Google Fonts.

## Architecture

- `public/`: site, optimized category images, logo/favicon, and a static recovery snapshot of the 318 original recipes.
- `server/worker.mjs`: Cloudflare entrypoint. Text assets are Worker modules; category images are fetched and cached from a pinned GitHub commit. No privileged Supabase key is used in the Worker or browser.
- `server/import.mjs`: HTTPS-only recipe importer. It validates hosts and public IPv4 resolution, checks every redirect, caps response size, and extracts schema.org Recipe JSON-LD. Imports are reviewed before publishing. Sites without structured recipe data or that block requests require manual entry.
- Supabase project `hgfykglqqqjltwjlznnx` is shared with Stream North by explicit user approval to stay on the Free tier. Family Kitchen uses only `fk_*` public tables, private `fk_private` helpers, `family-kitchen-uploads` bucket and `fk-invite` Edge Function. Stream North membership, data and auth settings remain unchanged.
- `supabase/migrations/`: versioned schema. `recipe-source-backup.json` preserves the original spreadsheet rows. Original numeric IDs are retained as text.
- `supabase/functions/fk-invite/index.ts`: validates the caller's real auth user and Family Kitchen admin membership before generating one-use invitation links. Gateway JWT validation is disabled because the function validates tokens itself. It never sends mail or exposes privileged keys. Invitations bypass the shared project's disabled public registration without changing that setting.

## Access model

Recipes remain publicly readable as on the original site. Only confirmed, invited Family Kitchen members can publish or rate. They cannot edit/delete existing recipes. Each person's stars, named lists, individual votes and archive queue are private. All family members can open original recipe attachments through short-lived signed URLs. Public rating summaries expose only averages and counts. Admin membership uses a protected email allowlist matched against verified auth.users records; user-editable metadata is not used for authorization. Crystal's `crystal.jepsen@gmail.com` account is the initial admin.

Existing Stream North users can use the same credentials if added to Family Kitchen. New relatives receive a Family Kitchen invitation link from Crystal, set a password, and gain no Stream North membership. Add/remove access through **My kitchen → Manage family members**. Invitation links are private credentials; do not log or publish them.

## Recipes and uploads

The source spreadsheet was imported once: https://docs.google.com/spreadsheets/d/1h_bcgd0ZaKj-kH5d3w5aL7AvXleg2Tmfhz1oM64T42c/edit#gid=244820223. It is preserved unchanged; ongoing submissions go to Supabase. It is not a two-way spreadsheet sync. All 318 original titles, quantities, instructions, categories, authors and source/image references are preserved. No original creation dates were available, so those remain null. New recipes have timestamps and drive Newly Added; until then, random recipes are featured under From the recipe box.

Manual submissions require title and description only. URL imports extract source-provided metadata. Images/PDFs are stored privately up to 10 MB; OCR and PDF text extraction run in the browser and require user review. Scanned PDFs are OCR'd page-by-page, limited to 15 pages to avoid exhausting mobile memory. Original files remain recoverable in Supabase. Drive archiving is queued and retryable but requires the one-time deployment documented in `docs/GOOGLE_DRIVE_SETUP.md`.

## Deploy and recover

See `docs/HANDOFF.md` for deployed versions and verification. Worker module names map `public/index.html` to `server/index.txt`, `styles.css` to `styles.txt`, `app.js` to `app.txt`, `config.js` to `config.txt`, `recipes.json` to `recipes.txt`, and `images.json` to `images.txt`. Upload those text modules plus `worker.mjs` and `import.mjs` as multipart modules through Cloudflare's API, main module `worker.mjs`, compatibility date `2026-11-29`. Bind `ASSET_COMMIT` to the exact GitHub commit containing the images. Enable the Worker's workers.dev subdomain. No automatic GitHub deployment is configured; source pushes alone do not update the Worker.

For schema changes use Supabase CLI `migration new`, review the generated SQL, apply to the confirmed project, and run permission checks/advisors. Do not modify `sn_*` tables. Never roll back Family Kitchen by restoring the whole shared database, which could rewind Stream North. Roll back the Cloudflare Worker version for code-only issues. Original source remains at GitHub commit `ef6f0eb1d6718377194ba0e6aa034237d56f65ba`; original images remain under `assets/`, and the uploaded asset ZIP remains available to the user. Database migrations add isolated objects and never remove the spreadsheet or shared Drive files.

The `scripts/deploy.mjs` helper automates the module upload described above: set a Cloudflare Workers API token in `CLOUDFLARE_API_TOKEN`, push the source commit first so images are reachable, then run `npm run deploy` (or `npm run deploy -- --preview`). It preserves existing Worker secrets. The browser dependencies are pinned in package.json/package-lock.json for auditing even though the runtime imports pinned CDN modules. The OCR section parser is also deployed as `ocr-parser.txt` from `public/ocr-parser.js`.
