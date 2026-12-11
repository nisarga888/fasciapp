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

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function whenLine(iso: string, tz: string, city: string) {
  const d = new Date(iso);
  const zone = tz || "UTC";
  let parts: Intl.DateTimeFormatPart[] = [];
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const place = city.trim() || zone.split("/").pop()?.replace(/_/g, " ") || zone;
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")} (${place} time)`;
}

function realName(v: unknown) {
  const s = String(v ?? "").replace(/[\r\n]/g, " ").trim().slice(0, 80);
  if (!s || /^(client|fasciapp member|fasciapp)$/i.test(s)) return "";
  return s;
}

async function senderName(admin: ReturnType<typeof createClient>, id: string) {
  const prof = await admin.from("practitioners").select("name,practice_name").eq("user_id", id).maybeSingle();
  const listed = realName(prof.data?.practice_name) || realName(prof.data?.name);
  if (listed) return listed;
  const labeled = await admin.rpc("fa_client_label", { p_user: id, p_booking: "" });
  const fromLabel = realName(labeled.data);
  if (fromLabel) return fromLabel;
  const got = await admin.auth.admin.getUserById(id);
  const meta = got.data?.user?.user_metadata || {};
  const email = got.data?.user?.email || "";
  return realName(meta.full_name || meta.name) || realName(email.split("@")[0]) || "";
}

async function clientReach(admin: ReturnType<typeof createClient>, id: string) {
  const got = await admin.auth.admin.getUserById(id);
  const meta = (got.data?.user?.user_metadata || {}) as Record<string, unknown>;
  const kind = await admin.from("account_kinds").select("phone,whatsapp").eq("user_id", id).maybeSingle();
  const email = String(got.data?.user?.email || "").trim();
  const phone = String(kind.data?.phone || meta.phone || "").replace(/[\r\n]/g, " ").trim().slice(0, 40);
  const whatsapp = String(kind.data?.whatsapp || meta.whatsapp || "").replace(/[\r\n]/g, " ").trim().slice(0, 40);
  return { email, phone, whatsapp };
}

function reachRows(reach: { email: string; phone: string; whatsapp: string }) {
  const shown = reach.whatsapp || reach.phone;
  const wa = shown.replace(/[^\d]/g, "");
  const phoneDigits = reach.phone.replace(/[^\d]/g, "");
  const html = [
    reach.email ? `Email: <a href="mailto:${esc(reach.email)}">${esc(reach.email)}</a>` : "",
    shown && wa ? `WhatsApp: <a href="https://wa.me/${wa}">${esc(shown)}</a>` : "",
    reach.phone && phoneDigits && phoneDigits !== wa ? `Phone: <a href="https://wa.me/${phoneDigits}">${esc(reach.phone)}</a>` : "",
  ].filter(Boolean);
  const text = [
    reach.email ? "Email: " + reach.email : "",
    shown ? "WhatsApp: " + shown : "",
    reach.phone && reach.phone !== shown ? "Phone: " + reach.phone : "",
  ].filter(Boolean);
  return { html, text };
}

async function isPractitioner(admin: ReturnType<typeof createClient>, id: string) {
  const kind = await admin.from("account_kinds").select("kind").eq("user_id", id).maybeSingle();
  if (kind.data?.kind === "practitioner") return true;
  if (kind.data?.kind === "client") return false;
  const prof = await admin.from("practitioners").select("name,city,address").eq("user_id", id).maybeSingle();
  const row = prof.data;
  return !!(row && (String(row.name || "").trim() || String(row.city || "").trim() || String(row.address || "").trim()));
}

async function practContact(admin: ReturnType<typeof createClient>, id: string) {
  const prof = await admin.from("practitioners").select("email").eq("user_id", id).maybeSingle();
  const listed = String(prof.data?.email || "").trim();
  const got = await admin.auth.admin.getUserById(id);
  const login = String(got.data?.user?.email || "").trim();
  return listed || login;
}

async function allowMail(admin: ReturnType<typeof createClient>, sender: string, target: string, dedupe: string) {
  const res = await admin.rpc("fa_client_mail_allow", { p_sender: sender, p_target: target, p_dedupe: dedupe });
  return res.data === true;
}

async function sendClientMail(to: string, replyTo: string, replyName: string, subject: string, html: string, text: string) {
  const key = Deno.env.get("BREVO_API_KEY") || "";
  if (!key || !to) return;
  await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "FasciApp", email: "hello@fasciapp.app" },
      replyTo: replyTo ? { email: replyTo, name: replyName || replyTo } : undefined,
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
      tags: ["client-message"],
    }),
  });
}

function letter(title: string, rows: string[], link: string) {
  const body = rows.map((row) => `<p style="margin:0 0 8px;font-size:15px;line-height:1.45;color:#243233">${row}</p>`).join("");
  return `<div style="background:#f6efe4;padding:24px;font-family:Georgia,serif"><div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:24px"><p style="margin:0 0 8px;letter-spacing:.14em;font-size:12px;color:#8A6537">FASCIAPP</p><h1 style="margin:0 0 12px;font-size:22px;color:#02191E">${esc(title)}</h1>${body}<p style="margin:18px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#C99E67;color:#02191E;text-decoration:none;border-radius:999px;padding:10px 16px;font-weight:700">Open in FasciApp</a></p></div></div>`;
}

async function sessionLine(admin: ReturnType<typeof createClient>, sender: string, recipient: string, bookingId: string) {
  const zone = await admin.from("practitioner_availability").select("tz,city_label").eq("user_id", sender).maybeSingle();
  let tz = zone.data?.tz || "UTC";
  let city = String(zone.data?.city_label || "").trim();
  const found = bookingId
    ? await admin.from("booking_requests").select("starts_at,session_minutes,modality,location").eq("id", bookingId).maybeSingle()
    : await admin.from("booking_requests").select("starts_at,session_minutes,modality,location").eq("practitioner_id", sender).eq("client_user_id", recipient).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const row = found.data;
  if (!row || !row.starts_at) return "";
  const location = String(row.location || "").trim();
  if (location) {
    city = location;
    const places = await admin.rpc("fa_booking_locations", { p_user: sender });
    const hit = (Array.isArray(places.data) ? places.data : []).find((l: { label?: string }) => String(l?.label || "") === location);
    if (hit?.tz) tz = String(hit.tz);
  }
  const when = whenLine(row.starts_at, tz, city);
  return [when, row.session_minutes ? row.session_minutes + " min" : "", row.modality || "", location ? "Location: " + location : ""].filter(Boolean).join(" · ");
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
  if (body.guest === true) {
    try { await mailGuest(admin, body); } catch { /* a missed note must not fail the booking */ }
    return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
  }
  const sender = String(body.sender || "");
  const recipient = String(body.recipient || "");
  if (!sender || !recipient || sender === recipient) return new Response(JSON.stringify({ skipped: "self" }), { headers: { "content-type": "application/json" } });
  webpush.setVapidDetails(conf.vapid_subject || "mailto:hello@fasciapp.app", conf.vapid_public, conf.vapid_private);
  const name = (await senderName(admin, sender)) || "FasciApp";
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
  try { await mailClient(admin, sender, recipient, String(body.id || ""), String(body.body || "")); } catch { /* push already went out */ }
  return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
});

async function plannedLine(admin: ReturnType<typeof createClient>, sessionId: string) {
  const row = await admin.from("planned_sessions").select("starts_at,modality,tz,practitioner_id,location").eq("id", sessionId).maybeSingle();
  const data = row.data;
  if (!data?.starts_at) return "";
  const zone = await admin.from("practitioner_availability").select("city_label").eq("user_id", data.practitioner_id).maybeSingle();
  const location = String(data.location || "").trim();
  const when = whenLine(data.starts_at, data.tz || "UTC", location || String(zone.data?.city_label || ""));
  return [when, data.modality || "", location ? "Location: " + location : ""].filter(Boolean).join(" · ");
}

async function mailClient(admin: ReturnType<typeof createClient>, sender: string, recipient: string, messageId: string, previewBody: string) {
  if (!messageId) return;
  const senderPract = await isPractitioner(admin, sender);
  const recipientPract = await isPractitioner(admin, recipient);
  if (senderPract === recipientPract) return;
  const who = await admin.auth.admin.getUserById(recipient);
  const to = String(who.data?.user?.email || "").trim();
  if (!to) return;
  const full = await admin.from("messages").select("body,session_id").eq("id", messageId).maybeSingle();
  const text = String(full.data?.body || previewBody || "").trim().slice(0, 2000);
  if (!text) return;
  if (!(await allowMail(admin, sender, to.toLowerCase(), "msg:" + messageId))) return;
  const named = await senderName(admin, sender);
  const name = named || (senderPract ? "Your practitioner" : "FasciApp");
  const from = senderPract
    ? await practContact(admin, sender)
    : String((await admin.auth.admin.getUserById(sender)).data?.user?.email || "").trim();
  const reach = senderPract ? { html: [] as string[], text: [] as string[] } : reachRows(await clientReach(admin, sender));
  const sessionId = String(full.data?.session_id || "");
  const session = sessionId
    ? await plannedLine(admin, sessionId)
    : await sessionLine(admin, senderPract ? sender : recipient, senderPract ? recipient : sender, "");
  const link = "https://fasciapp.app/app/?chat=" + encodeURIComponent(sender);
  const rows = [
    esc(name) + " wrote to you in FasciApp.",
    esc(text),
    session ? esc(session) : "",
    ...reach.html,
    from ? `Reply to <a href="mailto:${esc(from)}">${esc(from)}</a>` : "",
  ].filter(Boolean);
  const plain = [name + " wrote to you in FasciApp.", text, session, ...reach.text, from ? "Reply to " + from : "", link].filter(Boolean).join("\n\n");
  await sendClientMail(to, from, name, name + " sent you a message", letter("New message", rows, link), plain);
}

async function mailGuest(admin: ReturnType<typeof createClient>, body: any) {
  const booking = String(body.booking || "");
  const verb = body.verb === "suggest" ? "suggest" : "accept";
  const sender = String(body.sender || "");
  if (!/^[0-9a-f-]{36}$/i.test(booking) || !/^[0-9a-f-]{36}$/i.test(sender)) return;
  if (!(await isPractitioner(admin, sender))) return;
  const row = await admin.from("booking_requests").select("guest_email,guest_name,starts_at,session_minutes,modality,practitioner_id").eq("id", booking).maybeSingle();
  const data = row.data;
  const to = String(data?.guest_email || "").trim();
  if (!data || data.practitioner_id !== sender || !to) return;
  if (!(await allowMail(admin, sender, to.toLowerCase(), "guest:" + booking + ":" + verb))) return;
  const named = await senderName(admin, sender);
  const name = named || "Your practitioner";
  const from = await practContact(admin, sender);
  const session = await sessionLine(admin, sender, "", booking);
  const lead = verb === "suggest"
    ? name + " needs to suggest another time."
    : name + " accepted your session request.";
  const link = "https://fasciapp.app/app/?chat=" + encodeURIComponent(sender);
  const rows = [esc(lead), session ? esc(session) : "", from ? `Reply to <a href="mailto:${esc(from)}">${esc(from)}</a>` : ""].filter(Boolean);
  const plain = [lead, session, from ? "Reply to " + from : "", link].filter(Boolean).join("\n\n");
  await sendClientMail(to, from, name, lead, letter(verb === "suggest" ? "Another time" : "Session accepted", rows, link), plain);
}
