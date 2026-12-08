import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token)
  throw Error(
    "Set CLOUDFLARE_API_TOKEN with Workers Scripts Write permission.",
  );
const preview = process.argv.includes("--preview"),
  name = preview ? "family-kitchen-preview" : "family-kitchen";
const account =
  process.env.CLOUDFLARE_ACCOUNT_ID || "46bc3bbc8129d1a2400ab67bdd9f5cbe";
const revision =
  process.env.ASSET_COMMIT ||
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const bindings = [{ type: "plain_text", name: "ASSET_COMMIT", text: revision }];
bindings.push({ type: "kv_namespace", name: "FAMILY_PORTRAITS", namespace_id: "411185cfbf084704bebc28de374dc3e4" });
if (preview)
  bindings.push({ type: "plain_text", name: "PREVIEW", text: "true" });
const modules = {
  "worker.mjs": ["server/worker.mjs", "application/javascript+module"],
  "import.mjs": ["server/import.mjs", "application/javascript+module"],
  "index.txt": ["public/index.html", "text/plain"],
  "styles.txt": ["public/styles.css", "text/plain"],
  "app.txt": ["public/app.js", "text/plain"],
  "family.txt": ["public/family.js", "text/plain"],
  "nutrition.txt": ["public/nutrition.js", "text/plain"],
  "config.txt": ["public/config.js", "text/plain"],
  "recipes.txt": ["public/recipes.json", "text/plain"],
  "images.txt": ["public/images.json", "text/plain"],
  "ocr-parser.txt": ["public/ocr-parser.js", "text/plain"],
  "measurements.txt": ["public/measurements.js", "text/plain"],
};
const form = new FormData();
form.append(
  "metadata",
  new Blob(
    [
      JSON.stringify({
        main_module: "worker.mjs",
        compatibility_date: "2026-11-29",
        bindings,
        keep_bindings: ["secret_text"],
      }),
    ],
    { type: "application/json" },
  ),
);
for (const [filename, [path, type]] of Object.entries(modules))
  form.append(filename, new Blob([await readFile(path)], { type }), filename);
const res = await fetch(
  `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${name}`,
  { method: "PUT", headers: { Authorization: "Bearer " + token }, body: form },
);
const data = await res.json();
if (!data.success) throw Error(JSON.stringify(data.errors));
console.log(
  JSON.stringify({
    worker: name,
    version: data.result.deployment_id,
    assetCommit: revision,
  }),
);
const enable = await fetch(
  `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${name}/subdomain`,
  {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ enabled: true, previews_enabled: preview }),
  },
);
if (!enable.ok) throw Error("Uploaded, but could not enable workers.dev");
