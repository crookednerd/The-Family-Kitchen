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
    .select("role")
    .eq("email", user.email.toLowerCase())
    .maybeSingle();
  if (memberError)
    return reply({ error: "Membership service temporarily unavailable" }, 503);
  if (member?.role !== "admin")
    return reply({ error: "Family Kitchen admin access required" }, 403);
  try {
    const { email: raw } = await req.json();
    const email = String(raw || "")
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return reply({ error: "Enter a valid email address" }, 400);
    const { data: existing } = await admin
      .from("fk_members")
      .select("role")
      .eq("email", email)
      .maybeSingle();
    if (existing?.role === "admin")
      return reply({ error: "This email is already an administrator" }, 400);
    const { error } = await admin
      .from("fk_members")
      .upsert({ email, role: "member" });
    if (error) throw error;
    const { data, error: inviteError } = await admin.auth.admin.generateLink({
      type: "invite",
      email,
    });
    if (inviteError) {
      if (
        /already.*(registered|exists)|email.*exists/i.test(inviteError.message)
      )
        return reply({
          existing: true,
          message:
            "Added to Family Kitchen. They can sign in with their existing account.",
        });
      throw inviteError;
    }
    const link = new URL(origin);
    link.searchParams.set("invite_token", data.properties.hashed_token);
    return reply({
      link: link.href,
      message:
        "Share this private, one-use invitation with this family member. It expires automatically.",
    });
  } catch (e) {
    return reply(
      { error: e instanceof Error ? e.message : "Could not create invitation" },
      400,
    );
  }
});
