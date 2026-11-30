# Family Kitchen handoff — 2026-11-29

Confirmed repository: crookednerd/The-Family-Kitchen. Original deployment: https://crookednerd.github.io/The-Family-Kitchen/. Original source commit: ef6f0eb1d6718377194ba0e6aa034237d56f65ba. Original site is plain HTML/JavaScript, despite its previous README describing React/Vite.

Cloudflare account: 46bc3bbc8129d1a2400ab67bdd9f5cbe. New Workers: family-kitchen-preview and family-kitchen. Production address: https://family-kitchen.crystal-jepsen.workers.dev. Current deployment details and observed results will be appended after verification.

Supabase: hgfykglqqqjltwjlznnx, shared Stream North Free project. Separate Family Kitchen membership was explicitly authorized. A separate project creation was rejected by the two-active-free-project account limit; no paid resources were created and no existing project was paused. No Stream North records or settings were changed.

Imported 318 original recipes and 30 categories. Browser cards use all 30 attached category illustrations, with the attached logo/favicon. Static recipe recovery snapshot, original spreadsheet row backup, versioned SQL and original repository assets retained. New recipes are stored in Supabase, not written back into the original spreadsheet.

Implemented: compact expandable category grid and select, ingredient/name/author search, new recipe/random fallback section, mobile-first card grid, back to top, Drive link, manual/URL/upload submissions, device-side OCR/PDF extraction, recipe printing/link sharing, private stars and lists, ratings with public aggregate, separate membership and admin invitation links. Required manual fields: title and description.

Database verification passed: exact count 318/30; member recipe insert, archive queue, save and reload, list privacy between members, individual vote privacy and average aggregation, nonmember/anonymous denial, membership escalation denial, and no Stream North access from Family Kitchen membership. All test rows were rolled back. Public importer unit tests passed including quantities and nested steps. Advisors were checked; follow-up results recorded below.

Pending external setup: Google Drive archiving requires Apps Script authorization and two Worker secrets. See GOOGLE_DRIVE_SETUP.md. Until connected originals are attached privately in Supabase with a pending archive entry and can be retried from My kitchen. No Drive permissions were changed. The user's Google Drive connector cannot provide a reusable public website credential.

Limits: OCR can misread fractions/handwriting and must be reviewed; no paid AI is used. No automatic categorization or nutritional claims. Public recipe reading intentionally preserves previous visibility. There are no editing/deleting controls for published recipes in this release. Shared email-password recovery uses the project's existing mail configuration. Family Kitchen admin invitations use token-hash links independent of shared redirect settings.

## Additional observed checks

Live preview was visually inspected at 1363 px desktop and in 390 px phone / 768 px tablet frames. Document scroll widths matched viewport content widths (375/375 phone and 753/753 tablet including scrollbars). Recipe dialogs also had matching content and scroll widths. All 30 category selectors were reachable; ingredient search for avocado returned the two expected recipes. Image sizing and mobile header wrapping were corrected during review. The `__responsive` route only works on the preview Worker when PREVIEW=true; production does not bind PREVIEW.

Live HTTP tests used disposable test users (subsequently removed): real email/password sign-in; title-and-description-only recipe submission; star/list/rating write and subsequent read; private image upload and signed download; public download denied; unused file removed; admin invitation generation and token verification; new member could read only their Family Kitchen membership and had zero Stream North membership. The Allrecipes pancake import returned a title, seven ingredients and five steps, while localhost import was rejected. All test recipes, accounts, lists, votes and files were cleaned up and count returned to 318. Browser interactions were verified signed out; signed-in flows were exercised against real HTTP APIs, not through a signed-in browser session.

Final database advisors reported only the shared project's existing leaked-password-protection setting. No Family Kitchen-specific security advisories remained. Existing shared auth settings were preserved. Admin invitations initially exposed a missing service-role table grant during testing; the final migration grants only membership select/insert/update to the server role, and the invitation flow then passed.

## Production release

Production Worker deployed successfully with deployment ID `7c47a514dfad4f67ae8592aec7b65ea6`, using source/assets commit `555786ca6f9e9d8601372ccb1c07277d5bb235f7`. Production was opened in the browser and displayed the new branding, categories, and all 318 recipes. The browser loaded the application, styling and category images successfully. Separate terminal HTTP probes were denied by the workspace network restriction, so those probes do not establish asset response codes. Production has no PREVIEW binding, keeping the responsive test route disabled.

After production verification, the GitHub Pages root was changed to redirect to Cloudflare, preserving query strings and fragments. The original HTML is also preserved at `legacy/index.html`; the full original source remains recoverable at `ef6f0eb1d6718377194ba0e6aa034237d56f65ba`. Revert the root redirect to that file to return the old URL to the original implementation. Supabase and Drive originals do not need to be deleted to roll back presentation.

The original shared spreadsheet and Drive folder have not been edited. Google Drive archiving still awaits the one-time Apps Script setup. OCR mapping is conservative: recognized Ingredients/Instructions headings populate the corresponding fields; otherwise extracted text stays in family notes for manual organization. Password recovery relies on the existing shared auth mail/redirect configuration and was not tested end-to-end. New-member invitations were tested without changing the shared redirect configuration.


## Follow-up repair

Fixed three collection/history event bindings to use querySelectorAll via `$$`. Production upload succeeded for source commit `dd98f67975a2451dac4da090988e9c4f438e4651`, deployment `814becdd83e04fafaa6406387070c417`. No database changes. Signed-in browser and logo visual verification remain pending; earlier access-model descriptions above predate recipe editing.
