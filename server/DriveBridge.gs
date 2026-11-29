/** One-time setup: deploy as a web app, execute as yourself, access Anyone.
 * Set Script Property FAMILY_KITCHEN_SECRET to a randomly generated secret
 * (at least 32 characters). Store the same value as Cloudflare Worker secret
 * DRIVE_BRIDGE_SECRET. Put the deployed /exec URL in DRIVE_BRIDGE_URL.
 * No API billing, Advanced Drive Service, or recurring trigger is required.
 */
const FAMILY_FOLDER = "1dj6OqNBDYWDfXz5rDysVD5Lu1uHKKs1G";
function doPost(e) {
  try {
    const secret = PropertiesService.getScriptProperties().getProperty(
      "FAMILY_KITCHEN_SECRET",
    );
    if (!secret || secret.length < 32)
      throw new Error("Bridge secret is not configured.");
    const envelope = JSON.parse(e.postData.contents);
    const expected = Utilities.computeHmacSha256Signature(envelope.body, secret)
      .map((b) => ("0" + (b & 255).toString(16)).slice(-2))
      .join("");
    let mismatch = expected.length ^ String(envelope.signature).length;
    for (let i = 0; i < expected.length; i++)
      mismatch |=
        expected.charCodeAt(i) ^ String(envelope.signature).charCodeAt(i);
    if (mismatch) throw new Error("Invalid signature.");
    const data = JSON.parse(envelope.body);
    if (Math.abs(Date.now() - data.timestamp) > 300000)
      throw new Error("Expired request.");
    if (!/^[a-z0-9-]{1,80}$/i.test(data.id))
      throw new Error("Invalid recipe ID.");
    const types = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
      "application/pdf": ".pdf",
    };
    const type = String(data.type).split(";")[0];
    if (!types[type]) throw new Error("Unsupported file type.");
    const bytes = Utilities.base64Decode(data.data);
    if (bytes.length > 10485760) throw new Error("File too large.");
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const folder = DriveApp.getFolderById(FAMILY_FOLDER);
      const filename =
        String(data.name)
          .slice(0, 150)
          .replace(/[\x00-\x1f/\\]/g, "_") +
        " [" +
        data.id +
        "]" +
        types[type];
      const existing = folder.getFilesByName(filename);
      const file = existing.hasNext()
        ? existing.next()
        : folder.createFile(Utilities.newBlob(bytes, type, filename));
      file.setDescription(
        "Original Family Kitchen upload. Recipe ID: " + data.id,
      );
      return bridgeResponse({ ok: true, id: file.getId() });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return bridgeResponse({ error: err.message });
  }
}
function bridgeResponse(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
