# Family Kitchen handoff — 2026-11-29

Confirmed repository: crookednerd/The-Family-Kitchen. Original deployment: https://crookednerd.github.io/The-Family-Kitchen/. Original source commit: ef6f0eb1d6718377194ba0e6aa034237d56f65ba. Original site is plain HTML/JavaScript, despite its previous README describing React/Vite.

Cloudflare account: 46bc3bbc8129d1a2400ab67bdd9f5cbe. New Workers: family-kitchen-preview and family-kitchen. Production address: https://family-kitchen.crystal-jepsen.workers.dev. Current deployment details and observed results will be appended after verification.

Supabase: hgfykglqqqjltwjlznnx, shared Stream North Free project. Separate Family Kitchen membership was explicitly authorized. A separate project creation was rejected by the two-active-free-project account limit; no paid resources were created and no existing project was paused. No Stream North records or settings were changed.

Imported 318 original recipes and 30 categories. Browser cards use all 30 attached category illustrations, with the attached logo/favicon. Static recipe recovery snapshot, original spreadsheet row backup, versioned SQL and original repository assets retained. New recipes are stored in Supabase, not written back into the original spreadsheet.

Implemented: compact expandable category grid and select, ingredient/name/author search, new recipe/random fallback section, mobile-first card grid, back to top, Drive link, manual/URL/upload submissions, device-side OCR/PDF extraction, recipe printing/link sharing, private stars and lists, ratings with public aggregate, separate membership and admin invitation links. Required manual fields: title and description.

Database verification passed: exact count 318/30; member recipe insert, archive queue, save and reload, list privacy between members, individual vote privacy and average aggregation, nonmember/anonymous denial, membership escalation denial, and no Stream North access from Family Kitchen membership. All test rows were rolled back. Public importer unit tests passed including quantities and nested steps. Advisors were checked; follow-up results recorded below.

Pending external setup: Google Drive archiving requires Apps Script authorization and two Worker secrets. See GOOGLE_DRIVE_SETUP.md. Until connected originals are attached privately in Supabase with a pending archive entry and can be retried from My kitchen. No Drive permissions were changed. The user's Google Drive connector cannot provide a reusable public website credential.

Limits: OCR can misread fractions/handwriting and must be reviewed; no paid AI is used. No automatic categorization or nutritional claims. Public recipe reading intentionally preserves previous visibility. There are no editing/deleting controls for published recipes in this release. Shared email-password recovery uses the project's existing mail configuration. Family Kitchen admin invitations use token-hash links independent of shared redirect settings.
