import html from "./index.txt";
import css from "./styles.txt";
import app from "./app.txt";
import family from "./family.txt";
import nutrition from "./nutrition.txt";
import config from "./config.txt";
import recipes from "./recipes.txt";
import images from "./images.txt";
import ocrParser from "./ocr-parser.txt";
import measurements from "./measurements.txt";
import { importUrl } from "./import.mjs";
const SB = "https://hgfykglqqqjltwjlznnx.supabase.co",
  KEY = "sb_publishable_sB_kLvVLohFjTmDLWXebsg_WSKX3dKH";
const staticFiles = {
  "/ocr-parser.js": ["text/javascript", ocrParser],
  "/measurements.js": ["text/javascript", measurements],
  "/": ["text/html; charset=utf-8", html],
  "/index.html": ["text/html; charset=utf-8", html],
  "/styles.css": ["text/css", css],
  "/app.js": ["text/javascript", app],
  "/family.js": ["text/javascript", family],
  "/nutrition.js": ["text/javascript", nutrition],
  "/config.js": ["text/javascript", config],
  "/recipes.json": ["application/json", recipes],
  "/images.json": ["application/json", images],
};
const json = (v, status = 200) =>
  Response.json(v, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
async function authorize(req) {
  const token = req.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) throw Error("Please sign in first.");
  const headers = { apikey: KEY, Authorization: token };
  const auth = await fetch(SB + "/auth/v1/user", { headers });
  if (!auth.ok) throw Error("Please sign in again.");
  const user = await auth.json();
  if (!user.email_confirmed_at) throw Error("Confirm your email first.");
  const members = await fetch(
    SB +
      "/rest/v1/fk_members?select=role&email=eq." +
      encodeURIComponent(user.email.toLowerCase()),
    { headers },
  );
  if (!members.ok || !(await members.json()).length)
    throw Error("Your email has not been added to Family Kitchen.");
  return { user, headers };
}
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url),
      path = url.pathname;
    if(/^\/api\/cnf\/(food|nutrientamount|servingsize)$/.test(path)){
      if(req.method!=="GET")return new Response("Method not allowed",{status:405});
      const part=path.split("/").at(-1);
      const id=url.searchParams.get("id");
      if(id!==null && !/^\d{1,7}$/.test(id))return json({error:"Invalid food code"},400);
      if(part!=="food"&&!id)return json({error:"Food code required"},400);
      const upstream="https://food-nutrition.canada.ca/api/canadian-nutrient-file/"+part+"/?lang=en&type=json"+(id?"&id="+encodeURIComponent(id):"");
      try{
        const upstreamResponse=await fetch(upstream,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});
        if(!upstreamResponse.ok)return json({error:"Canadian Nutrient File temporarily unavailable"},502);
        if((Number(upstreamResponse.headers.get("content-length"))||0)>8e6)return json({error:"Response too large"},502);
        const contents=await upstreamResponse.text();
        if(contents.length>8e6)return json({error:"Response too large"},502);
        JSON.parse(contents);
        return new Response(contents,{headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=86400","X-Content-Type-Options":"nosniff"}});
      }catch(error){console.warn("CNF API lookup unavailable");return json({error:"Canadian food data unavailable"},503);}
    }
    if(path==="/steam.mp4"){
      if(req.method!=="GET"&&req.method!=="HEAD")return new Response("Method not allowed",{status:405});
      const headers={"Content-Type":"video/mp4","Cache-Control":"public, max-age=86400","X-Content-Type-Options":"nosniff"};
      if(!env.FAMILY_PORTRAITS)return new Response("Steam unavailable",{status:503});
      const key="fk-steam-overlay-v1";
      const cached=await env.FAMILY_PORTRAITS.get(key,"arrayBuffer");
      if(cached)return new Response(req.method==="HEAD"?null:cached,{headers});
      const source="https://v3b.fal.media/files/b/0ab48faa/HlndJHzRww-S_pA488YoC_MQJ3Ynpn.mp4";
      try{
        const response=await fetch(source);
        if(!response.ok)return new Response("Steam video not available",{status:404});
        const body=await response.arrayBuffer();
        if(body.byteLength<1000||body.byteLength>12000000)return new Response("Invalid steam asset",{status:502});
        ctx.waitUntil(env.FAMILY_PORTRAITS.put(key,body));
        return new Response(req.method==="HEAD"?null:body,{headers});
      }catch(error){console.warn("Steam asset fallback required");return new Response("Steam video unavailable",{status:503});}
    }
    if (path === "/__responsive" && env.PREVIEW === "true")
      return new Response(
        '<!doctype html><html><head><title>Family Kitchen responsive checks</title></head><body style="margin:16px;background:#e5d8c5;font:16px sans-serif"><h1>Responsive preview</h1><div style="display:flex;gap:24px;align-items:start"><section><h2>390 px phone</h2><iframe title="Phone preview" src="/" style="width:390px;height:844px;border:1px solid #888"></iframe></section><section><h2>768 px tablet</h2><iframe title="Tablet preview" src="/" style="width:768px;height:1024px;border:1px solid #888"></iframe></section></div></body></html>',
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    if (/^\/api\/portrait\/(erykah|vanessa|crystal|trisha|caroline|donna|lorraine)$/.test(path)) {
      if(req.method!=="GET")return new Response("Method not allowed",{status:405});
      try {await authorize(req);}catch {return new Response("Access denied",{status:403,headers:{"Cache-Control":"no-store"}});}
      if(!env.FAMILY_PORTRAITS)return new Response("Portrait storage unavailable",{status:503});
      const key=path.split("/").at(-1);
      const data=await env.FAMILY_PORTRAITS.get(key,"arrayBuffer");
      return data?new Response(data,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}}):new Response("Not found",{status:404});
    }
    if (/^\/api\/profile-photo\/[0-9a-f-]{36}$/.test(path)) {
      if (req.method !== "GET") return new Response("Method not allowed", {status:405});
      let auth;
      try { auth=await authorize(req); }
      catch { return new Response("Access denied", {status:403,headers:{"Cache-Control":"no-store"}}); }
      const profileId=path.split("/").at(-1);
      const profile=await fetch(
        SB+"/rest/v1/fk_profiles?select=photo_path&id=eq."+encodeURIComponent(profileId),
        {headers:auth.headers}
      );
      if(!profile.ok) return new Response("Profile unavailable",{status:403,headers:{"Cache-Control":"no-store"}});
      const rows=await profile.json();
      const photoPath=rows?.[0]?.photo_path;
      if(!photoPath) return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}});
      if(!/^[0-9a-f-]{36}\/avatars\/[0-9a-f-]{36}\.jpg$/.test(photoPath))
        return new Response("Invalid photo reference",{status:400,headers:{"Cache-Control":"no-store"}});
      const photo=await fetch(
        SB+"/storage/v1/object/authenticated/family-kitchen-uploads/"+photoPath,
        {headers:auth.headers}
      );
      if(!photo.ok) return new Response("Photo unavailable",{status:404,headers:{"Cache-Control":"no-store"}});
      return new Response(photo.body,{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }
    if (path.startsWith("/api/")) {
      if (req.method !== "POST")
        return json({ error: "Method not allowed" }, 405);
      if (req.headers.get("Origin") !== url.origin)
        return json({ error: "Request origin not allowed" }, 403);
      if (Number(req.headers.get("Content-Length") || 0) > 5000)
        return json({ error: "Request too large" }, 413);
      let auth;
      try {
        auth = await authorize(req);
      } catch (e) {
        return json({ error: e.message }, 403);
      }
      try {
        const data = await req.json();
        if (path === "/api/import") {
          if (typeof data.url !== "string" || data.url.length > 2048)
            return json({ error: "Invalid URL" }, 400);
          return json(await importUrl(data.url));
        }
        if (path === "/api/archive") {
          if (!env.DRIVE_BRIDGE_URL || !env.DRIVE_BRIDGE_SECRET)
            return json(
              {
                error: "Google Drive archiving awaits the one-time connection.",
              },
              503,
            );
          const res = await fetch(
            SB +
              "/rest/v1/fk_recipes?select=id,title,attachment_path,created_by&id=eq." +
              encodeURIComponent(data.recipe_id),
            { headers: auth.headers },
          );
          const [recipe] = await res.json();
          if (
            !recipe ||
            recipe.created_by !== auth.user.id ||
            !recipe.attachment_path
          )
            return json({ error: "Upload not found" }, 404);
          const file = await fetch(
            SB +
              "/storage/v1/object/authenticated/family-kitchen-uploads/" +
              recipe.attachment_path,
            { headers: auth.headers },
          );
          if (!file.ok) return json({ error: "Upload unavailable" }, 400);
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = "";
          for (let i = 0; i < bytes.length; i += 8192)
            binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
          const payload = {
            id: recipe.id,
            name: recipe.title,
            type: file.headers.get("content-type"),
            data: btoa(binary),
            timestamp: Date.now(),
          };
          const body = JSON.stringify(payload),
            key = await crypto.subtle.importKey(
              "raw",
              new TextEncoder().encode(env.DRIVE_BRIDGE_SECRET),
              { name: "HMAC", hash: "SHA-256" },
              false,
              ["sign"],
            );
          const signature = [
            ...new Uint8Array(
              await crypto.subtle.sign(
                "HMAC",
                key,
                new TextEncoder().encode(body),
              ),
            ),
          ]
            .map((x) => x.toString(16).padStart(2, "0"))
            .join("");
          const result = await fetch(env.DRIVE_BRIDGE_URL, {
            method: "POST",
            body: JSON.stringify({ body, signature }),
            redirect: "follow",
          }).then((r) => r.json());
          if (result.error) throw Error(result.error);
          await fetch(
            SB +
              "/rest/v1/fk_upload_archives?recipe_id=eq." +
              encodeURIComponent(recipe.id),
            {
              method: "PATCH",
              headers: { ...auth.headers, "Content-Type": "application/json" },
              body: JSON.stringify({ state: "done" }),
            },
          );
          return json({ ok: true });
        }
        return json({ error: "Not found" }, 404);
      } catch (e) {
        return json({ error: e.message || "Request failed" }, 400);
      }
    }
    if (!["GET", "HEAD"].includes(req.method))
      return new Response("Method not allowed", { status: 405 });
    let response;
    if (staticFiles[path]) {
      const [type, body] = staticFiles[path];
      response = new Response(req.method === "HEAD" ? null : body, {
        headers: {
          "Content-Type": type,
          "Cache-Control": "no-cache, must-revalidate",
        },
      });
    } else if (/^\/images\/[a-z0-9-]+\.webp$/.test(path)) {
      const source =
        "https://raw.githubusercontent.com/crookednerd/The-Family-Kitchen/" +
        env.ASSET_COMMIT +
        "/public" +
        path;
      const asset = await fetch(source, {
        cf: { cacheTtl: 86400, cacheEverything: true },
      });
      response = new Response(req.method === "HEAD" ? null : asset.body, {
        status: asset.status,
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "public, max-age=86400",
        },
      });
    } else return new Response("Not found", { status: 404 });
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    response.headers.set(
      "X-Frame-Options",
      env.PREVIEW === "true" ? "SAMEORIGIN" : "DENY",
    );
    response.headers.set(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    return response;
  },
};
