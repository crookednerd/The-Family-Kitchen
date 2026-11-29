# Connect original uploads to the family Drive folder (free)
The website already reads screenshot text with Tesseract.js in the browser and PDF text with PDF.js. Review text before publishing. An original file is stored privately in Supabase with its recipe. Archiving into the exact family Drive folder requires one-time authorization from a Google account with write access. ChatGPT's Drive connection cannot be reused by a public website.

1. Open https://script.google.com and choose **New project**.
2. Name it **Family Kitchen uploads**. Paste the contents of `server/DriveBridge.gs` into `Code.gs`.
3. In **Project settings → Script properties**, add `FAMILY_KITCHEN_SECRET` with a random password of at least 32 characters. Keep it private.
4. Choose **Deploy → New deployment → Web app**. Set **Execute as: Me**, and **Who has access: Anyone**. The HMAC signature protects upload requests even though the URL is reachable publicly.
5. Click **Deploy**, authorize access to your Drive, and copy the web app URL ending in `/exec`.
6. In Cloudflare, open the **family-kitchen** Worker → **Settings → Variables and Secrets**. Add `DRIVE_BRIDGE_URL` (the `/exec` URL) and `DRIVE_BRIDGE_SECRET` (the same private password) as secrets. Deploy the settings update.
7. In Family Kitchen, submit a small screenshot and check that its original appears in the shared Drive folder.

Supabase originals are preserved if Drive is unavailable. The My kitchen account page offers retry for pending archives. Duplicate retries reuse the same filename/recipe ID. Do not make uploads public or change the shared folder's permissions. Apps Script has free daily quotas; uploads are not guaranteed while quotas are exhausted. Text recognition runs on the user's device; it does not automatically identify ingredients versus instructions.
