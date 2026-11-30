import { createClient } from "npm:@supabase/supabase-js@2.86.0";
const origin = "https://family-kitchen.crystal-jepsen.workers.dev";
const allowed = new Set([
  origin,
  "https://family-kitchen-preview.crystal-jepsen.workers.dev",
]);
Deno.serve(async (req: Request) => {
  const from = req.headers.get("Origin") || "";
  const headers = {
    "Access-Control-Allow-Origin": allowed.has(from) ? from : origin,
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  if (req.method === "OPTIONS") return new Response(null, { headers });
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers });
  if (req.method !== "POST" || !allowed.has(from))
    return reply({ error: "Request not allowed" }, 403);
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "");
  if (!token) return reply({ error: "Sign in first" }, 401);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const {
    data: { user },
    error: authError,
  } = await admin.auth.getUser(token);
  if (authError || !user?.email_confirmed_at || !user.email)
    return reply({ error: "Invalid session" }, 401);
  const { data: member, error: memberError } = await admin
    .from("fk_members")
    .select("role,can_edit_recipes")
    .eq("email", user.email.toLowerCase())
    .maybeSingle();
  if (memberError)
    return reply({ error: "Membership service temporarily unavailable" }, 503);
  if (member?.role !== "admin" && !member?.can_edit_recipes)
    return reply({ error: "Family editor access required" }, 403);
  try {
    const { email: raw, display_name: displayName } = await req.json();
    const email = String(raw || "")
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return reply({ error: "Enter a valid email address" }, 400);
    const { data: existing, error: existingError } = await admin
      .from("fk_members").select("role,can_edit_recipes").eq("email", email).maybeSingle();
    if(existingError)throw existingError;
    if(existing?.role==="admin")return reply({error:"Owner access is protected"},403);
    if(!existing){
      const {error}=await admin.from("fk_members").insert({
        email,role:"member",display_name:String(displayName||"").trim()||null
      });
      if(error)throw error;
    }
    let type: "invite" | "magiclink" = "invite";
    let {data,error: inviteError}=await admin.auth.admin.generateLink({type,email});
    if(inviteError && /already.*(registered|exists)|email.*exists|user.*registered/i.test(inviteError.message)){
      type="magiclink";
      const retry=await admin.auth.admin.generateLink({type,email});
      data=retry.data;inviteError=retry.error;
    }
    if(inviteError)throw inviteError;
    const link = new URL(origin);
    link.searchParams.set("invite_token", data.properties.hashed_token);
    link.searchParams.set("invite_type", type);
    return reply({
      link: link.href,
      message:
        "Share this private, one-use sign-in link with this family member. It expires automatically.",
    });
  } catch (e) {
    return reply(
      { error: e instanceof Error ? e.message : "Could not create invitation" },
      400,
    );
  }
});
