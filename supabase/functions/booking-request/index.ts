// Guest booking requests, and the practitioner email for every request.
// Uses the project Turnstile secret and the Brevo key already used for scan mail.
// Deploy with verify_jwt off. Signed-in requests are saved by fa_place_booking;
// this function emails the practitioner and accepts guest requests.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}

function clip(v: unknown, n: number) {
  return String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function mailLink(email: string) {
  const clean = email.replace(/[\s<>"']/g, "");
  if (!clean || !clean.includes("@")) return "";
  return `<a href="mailto:${esc(clean)}">${esc(email)}</a>`;
}

function waLink(phone: string) {
  const digits = phone.replace(/[^\d]/g, "");
  if (!digits) return "";
  return `<a href="https://wa.me/${digits}">${esc(phone)}</a>`;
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

function mailHtml(title: string, rows: string[], link: string) {
  const body = rows.map((row) => `<p style="margin:0 0 8px;font-size:15px;line-height:1.45;color:#243233">${row}</p>`).join("");
  return `<div style="background:#f6efe4;padding:24px;font-family:Georgia,serif"><div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:24px"><p style="margin:0 0 8px;letter-spacing:.14em;font-size:12px;color:#8A6537">FASCIAPP</p><h1 style="margin:0 0 12px;font-size:22px;color:#02191E">${title}</h1>${body}<p style="margin:18px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#C99E67;color:#02191E;text-decoration:none;border-radius:999px;padding:10px 16px;font-weight:700">Open in FasciApp</a></p></div></div>`;
}

async function addToNews(email: string, name: string) {
  const key = Deno.env.get("BREVO_API_KEY") || "";
  if (!key || !email) return;
  await fetch("https://api.brevo.com/v3/contacts", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ email, listIds: [4], updateEnabled: true, attributes: name ? { FIRSTNAME: name } : undefined }),
  });
}

async function sendMail(to: string, subject: string, html: string, text: string) {
  const key = Deno.env.get("BREVO_API_KEY") || "";
  if (!key || !to) return;
  await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "FasciApp", email: "hello@fasciapp.app" },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
      tags: ["booking-request"],
    }),
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "That didn't work. Please try again." }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: "That didn't work. Please try again." }, 400); }
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) return json({ error: "Booking isn't available right now." }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const action = clip(body.action, 20) || "request";
  const practitioner = clip(body.practitioner_id, 40);

  if (action === "mail") {
    const id = clip(body.id, 40);
    const sent = await sendRequestMail(admin, id);
    return json({ ok: sent });
  }

  if (!/^[0-9a-f-]{36}$/i.test(practitioner)) return json({ error: "Choose a practitioner." }, 400);
  const email = clip(body.email, 120);
  const whatsapp = clip(body.whatsapp, 40);
  const phone = clip(body.phone, 40);
  const news = body.news === true;
  if (!email && !whatsapp && !phone) return json({ error: "Add an email, a WhatsApp number, or a phone number." }, 400);
  const secret = Deno.env.get("TURNSTILE_SECRET") || "";
  if (!secret) return json({ error: "Booking isn't available right now." }, 503);
  const ip = (req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0] || "").trim();
  const form = new FormData();
  form.set("secret", secret);
  form.set("response", clip(body.token, 2048));
  if (ip) form.set("remoteip", ip);
  const check = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  const verdict = await check.json().catch(() => ({ success: false }));
  if (!verdict.success) return json({ error: "Please complete the security check." }, 400);
  const hash = await sha256("book\n" + ip + "\n" + (req.headers.get("user-agent") || ""));
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recent = await admin.from("booking_rate").select("id", { count: "exact", head: true }).eq("ip_hash", hash).gt("created_at", since);
  if ((recent.count || 0) >= 5) return json({ error: "Please wait a little while before another request." }, 429);
  await admin.from("booking_rate").insert({ ip_hash: hash });
  const placed = await admin.rpc("fa_place_guest_booking", {
    p_practitioner: practitioner,
    p_starts: clip(body.starts_at, 40),
    p_modality: clip(body.modality, 80),
    p_note: clip(body.note, 500),
    p_name: clip(body.name, 80),
    p_email: email,
    p_phone: phone,
    p_whatsapp: whatsapp,
    p_news: news,
  });
  if (placed.error) return json({ error: placed.error.message || "That time was just taken." }, 400);
  if (news && email) await addToNews(email, clip(body.name, 80));
  await sendRequestMail(admin, String(placed.data || ""));
  return json({ id: placed.data });
});

async function sendRequestMail(admin: ReturnType<typeof createClient>, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const row = await admin.from("booking_requests").select("practitioner_id,guest_name,guest_email,guest_phone,guest_whatsapp,starts_at,session_minutes,modality,note,client_user_id").eq("id", id).maybeSingle();
  const data = row.data;
  if (!data) return false;
  const who = await admin.auth.admin.getUserById(data.practitioner_id);
  const to = who.data?.user?.email || "";
  const zone = await admin.from("practitioner_availability").select("tz,city_label").eq("user_id", data.practitioner_id).maybeSingle();
  const tz = zone.data?.tz || "UTC";
  const city = String(zone.data?.city_label || "").trim();
  let name = clip(data.guest_name, 80);
  let email = clip(data.guest_email, 120);
  let phone = clip(data.guest_phone, 40);
  let whatsapp = clip(data.guest_whatsapp, 40);
  if (data.client_user_id) {
    const kind = await admin.from("account_kinds").select("display_name").eq("user_id", data.client_user_id).maybeSingle();
    const prof = await admin.from("practitioners").select("name,email,phone,whatsapp").eq("user_id", data.client_user_id).maybeSingle();
    const user = await admin.auth.admin.getUserById(data.client_user_id);
    const meta = (user.data?.user?.user_metadata || {}) as Record<string, unknown>;
    name = name || clip(kind.data?.display_name, 80) || clip(prof.data?.name, 80) || clip(meta.full_name || meta.name, 80);
    email = email || clip(user.data?.user?.email, 120) || clip(prof.data?.email, 120);
    phone = phone || clip(prof.data?.phone, 40) || clip(meta.phone, 40) || clip(user.data?.user?.phone, 40);
    whatsapp = whatsapp || clip(meta.whatsapp, 40) || (prof.data?.whatsapp ? phone : "");
  }
  const shownWa = whatsapp || phone;
  const link = "https://fasciapp.app/app/?open=inbox&booking=" + id;
  const whoLine = esc(name || "Client") + (data.client_user_id ? "" : " · Guest");
  const when = esc(whenLine(data.starts_at, tz, city) + " · " + data.session_minutes + " min");
  const htmlRows = [
    whoLine,
    when,
    data.modality ? esc(String(data.modality)) : "",
    data.note ? esc(String(data.note)) : "",
    email ? "Email: " + mailLink(email) : "",
    shownWa ? "WhatsApp: " + waLink(shownWa) : "",
    phone && whatsapp && phone.replace(/[^\d]/g, "") !== whatsapp.replace(/[^\d]/g, "") ? "Phone: " + waLink(phone) : "",
  ].filter(Boolean);
  const textRows = [
    (name || "Client") + (data.client_user_id ? "" : " · Guest"),
    whenLine(data.starts_at, tz, city) + " · " + data.session_minutes + " min",
    data.modality || "",
    data.note || "",
    email ? "Email: " + email : "",
    shownWa ? "WhatsApp: " + shownWa : "",
    phone && phone !== shownWa ? "Phone: " + phone : "",
    link,
  ].filter(Boolean);
  await sendMail(to, "New session request", mailHtml("New session request", htmlRows, link), textRows.join("\n"));
  return true;
}
