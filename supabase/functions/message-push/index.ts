// Inbox Web Push. Called by a Database Webhook on public.messages INSERT.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:hello@fasciapp.app).
// The webhook Authorization bearer must be the service role key, or MESSAGE_PUSH_SECRET if you set one.
// Deploy with Verify JWT off if the webhook sends that secret instead of a user JWT.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

function preview(body: string) {
  const lines = String(body || "").split("\n").map(s => s.trim()).filter(Boolean);
  const url = lines[1] || "";
  const title = /^https:\/\/fasciapp\.app\/p\/[a-z0-9-]+\/toolkit/i.test(url) ? lines[0] : lines[0] || "";
  return title.replace(/\s+/g, " ").slice(0, 80);
}

async function senderName(admin: ReturnType<typeof createClient>, id: string) {
  const kind = await admin.from("account_kinds").select("display_name").eq("user_id", id).maybeSingle();
  const named = String(kind.data?.display_name || "").trim();
  if (named) return named.slice(0, 80);
  const got = await admin.auth.admin.getUserById(id);
  const meta = got.data?.user?.user_metadata || {};
  const email = got.data?.user?.email || "";
  return String(meta.full_name || meta.name || email.split("@")[0] || "FasciApp").trim().slice(0, 80);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const secret = Deno.env.get("MESSAGE_PUSH_SECRET") || "";
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.replace(/^Bearer\s+/i, "");
  if (!bearer || (bearer !== service && (!secret || bearer !== secret))) return new Response("no", { status: 401 });
  const pub = Deno.env.get("VAPID_PUBLIC_KEY") || "";
  const priv = Deno.env.get("VAPID_PRIVATE_KEY") || "";
  if (!pub || !priv) return new Response(JSON.stringify({ skipped: "vapid" }), { headers: { "content-type": "application/json" } });
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const row = body.record || body;
  const sender = String(row.sender || "");
  const recipient = String(row.recipient || "");
  if (!sender || !recipient || sender === recipient) return new Response(JSON.stringify({ skipped: "self" }), { headers: { "content-type": "application/json" } });
  const admin = createClient(Deno.env.get("SUPABASE_URL") || "", service);
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") || "mailto:hello@fasciapp.app", pub, priv);
  const name = await senderName(admin, sender);
  const text = preview(String(row.body || ""));
  const subs = await admin.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", recipient);
  const payload = JSON.stringify({ title: name, body: text, url: "./?chat=" + encodeURIComponent(sender), tag: "fa-" + sender });
  for (const sub of subs.data || []) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
    } catch (e: any) {
      const status = e?.statusCode;
      if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("user_id", recipient).eq("endpoint", sub.endpoint);
    }
  }
  return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
});
