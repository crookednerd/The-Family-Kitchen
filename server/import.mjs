export function publicUrl(value) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    (u.port && u.port !== "443")
  )
    throw Error("Use a public HTTPS recipe URL.");
  const h = u.hostname.toLowerCase();
  if (
    !h.includes(".") ||
    h.includes(":") ||
    /^\d/.test(h) ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".localhost") ||
    h.endsWith(".test") ||
    h.endsWith(".invalid")
  )
    throw Error("That address is not a public recipe website.");
  return u;
}
export function publicIPv4(ip) {
  const p = ip.split(".").map(Number);
  return (
    p.length === 4 &&
    p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
    !(
      p[0] === 0 ||
      p[0] === 10 ||
      p[0] === 127 ||
      p[0] >= 224 ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && (p[1] === 168 || p[1] === 0)) ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
      (p[0] === 198 && (p[1] === 18 || p[1] === 19))
    )
  );
}
export function text(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => {
      const p =
        n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : Number(n);
      return p > 0 && p <= 0x10ffff ? String.fromCodePoint(p) : "";
    })
    .replace(
      /&(?:amp|quot|apos|lt|gt|nbsp);/g,
      (s) =>
        ({
          "&amp;": "&",
          "&quot;": '"',
          "&apos;": "'",
          "&lt;": "<",
          "&gt;": ">",
          "&nbsp;": " ",
        })[s],
    )
    .trim();
}
function findRecipe(v) {
  if (!v || typeof v !== "object") return null;
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = findRecipe(x);
      if (r) return r;
    }
    return null;
  }
  if ([v["@type"]].flat().some((t) => String(t).split("/").at(-1) === "Recipe"))
    return v;
  for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) {
    const r = findRecipe(v[key]);
    if (r) return r;
  }
  return null;
}
function steps(v) {
  if (typeof v === "string") return [text(v)];
  if (Array.isArray(v)) return v.flatMap(steps);
  if (v?.itemListElement) return steps(v.itemListElement);
  if (v?.text) return [text(v.text)];
  return [];
}
function imageCandidates(value){
 if(typeof value==="string")return [value];
 if(Array.isArray(value))return value.flatMap(imageCandidates);
 if(value&&typeof value==="object")return imageCandidates(value.url||value.contentUrl||value.thumbnailUrl||"");
 return [];
}
function safeImage(value,base){
 for(const candidate of imageCandidates(value)){
  try{const u=publicUrl(new URL(text(candidate),base).href);if(u.href.length<=2048)return u.href;}catch{}
 }
 return "";
}
export function socialPreviewImage(html,base){
 const meta=[...html.matchAll(/<meta\b[^>]*>/gi)].map(m=>{
  const attrs={};for(const a of m[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4];
  return attrs;
 });
 for(const name of ["og:image","og:image:secure_url","twitter:image"]){
  const found=meta.find(a=>(a.property||a.name||"").toLowerCase()===name);
  if(found){const image=safeImage(found.content,base);if(image)return image;}
 }
 return "";
}
function importedYield(value) {
 const first=[value||[]].flat().map(text).find(Boolean)||"";
 if(!first || /\\d\\s*[-–]\\s*\\d/.test(first))return first;
 const m=first.match(/^(?:serves?|makes?|yield:?|servings?:?)?\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(?:servings?|people|portions?|pieces?|cookies?|muffins?|slices?|squares?|bars?))?\\s*$/i);
 return m?m[1]:first;
}
function importedDuration(value) {
 const raw=text(value);
 const match=raw.match(/^P(?:(\\d+)D)?(?:T(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?)?$/i);
 if(!match||!match.slice(1).some(x=>x!==undefined))return raw;
 return [["day",match[1]],["hour",match[2]],["minute",match[3]],["second",match[4]]]
  .filter(([,n])=>n!==undefined&&Number(n)>0)
  .map(([name,n])=>Number(n)+" "+name+(Number(n)===1?"":"s")).join(" ")||"0 minutes";
}
export function extractRecipe(html, url) {
  const scripts = [
    ...html.matchAll(
      /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ];
  let recipe;
  for (const s of scripts) {
    try {
      recipe = findRecipe(JSON.parse(s[1]));
      if (recipe) break;
    } catch {}
  }
  if (!recipe)
    throw Error(
      "This page has no readable recipe data. Please enter the title and description manually.",
    );
  return {
    title: text(recipe.name).slice(0, 200),
    description: text(recipe.description).slice(0, 10000),
    ingredients: [recipe.recipeIngredient || []].flat().map(text).join("\n"),
    steps: steps(recipe.recipeInstructions).join("\n"),
    author: [recipe.author || []]
      .flat()
      .map((a) => text(typeof a === "string" ? a : a.name))
      .join(", ")
      .slice(0, 200),
    servings: importedYield(recipe.recipeYield),
    prep_time: importedDuration(recipe.prepTime),
    cook_time: importedDuration(recipe.cookTime),
    link: url,
    image: socialPreviewImage(html,url) || safeImage(recipe.image,url),
  };
}
export async function importUrl(value) {
  let url = publicUrl(value);
  for (let i = 0; i < 5; i++) {
    const dns = await fetch(
      "https://cloudflare-dns.com/dns-query?name=" +
        encodeURIComponent(url.hostname) +
        "&type=A",
      {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(5000),
      },
    ).then((r) => r.json());
    const ips = (dns.Answer || []).filter((a) => a.type === 1);
    if (!ips.length || ips.some((a) => !publicIPv4(a.data)))
      throw Error("Could not verify this public website address.");
    const res = await fetch(url, {
      redirect: "manual",
      headers: {
        Accept: "text/html",
        "User-Agent": "FamilyKitchenRecipeImporter/1.0",
      },
      signal: AbortSignal.timeout(12000),
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      url = publicUrl(new URL(res.headers.get("location"), url).href);
      continue;
    }
    if (!res.ok)
      throw Error(
        "The website blocked this import. You can still add the recipe manually.",
      );
    if (!res.headers.get("content-type")?.includes("text/html"))
      throw Error("Use a recipe webpage URL. For PDFs, use Upload a file.");
    let length = 0,
      html = "";
    const reader = res.body.getReader(),
      decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 1500000) {
        await reader.cancel();
        throw Error("This page is too large to import.");
      }
      html += decoder.decode(value, { stream: true });
    }
    html += decoder.decode();
    return extractRecipe(html, url.href);
  }
  throw Error("This page redirected too many times.");
}
