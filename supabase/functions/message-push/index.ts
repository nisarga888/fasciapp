// Inbox Web Push. The database trigger posts each new message here.
// VAPID keys and the hook secret are read from private.push_config through
// fa_push_config(), which only the service role can call.
// Deploy with verify_jwt = false. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
// are provided by the platform.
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
  const url = Deno.env.get("SUPABASE_URL") || "";
  if (!service || !url) return new Response(JSON.stringify({ skipped: "env" }), { status: 500, headers: { "content-type": "application/json" } });
  const admin = createClient(url, service);
  const cfg = await admin.rpc("fa_push_config");
  const conf = Array.isArray(cfg.data) ? cfg.data[0] : cfg.data;
  const secret = req.headers.get("x-push-secret") || "";
  if (cfg.error || !conf || !conf.hook_secret || secret !== conf.hook_secret) return new Response("no", { status: 401 });
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const sender = String(body.sender || "");
  const recipient = String(body.recipient || "");
  if (!sender || !recipient || sender === recipient) return new Response(JSON.stringify({ skipped: "self" }), { headers: { "content-type": "application/json" } });
  webpush.setVapidDetails(conf.vapid_subject || "mailto:hello@fasciapp.app", conf.vapid_public, conf.vapid_private);
  const name = await senderName(admin, sender);
  const text = preview(String(body.body || ""));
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
