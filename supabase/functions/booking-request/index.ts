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

function realName(v: unknown) {
  const s = clip(v, 80);
  if (!s || /^(client|fasciapp member|fasciapp)$/i.test(s)) return "";
  return s;
}

function localPart(email: string) {
  return realName(email.split("@")[0] || "");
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

  if (action === "news") {
    const header = req.headers.get("authorization") || "";
    const token = header.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in first." }, 401);
    const who = await admin.auth.getUser(token);
    const user = who.data?.user;
    if (!user || !user.email) return json({ error: "Sign in first." }, 401);
    if (body.news === true) await addToNews(user.email, clip(body.name, 80));
    return json({ ok: true });
  }

  return json({ error: "Create a free account to request a session." }, 400);
});

async function sendRequestMail(admin: ReturnType<typeof createClient>, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const row = await admin.from("booking_requests").select("practitioner_id,guest_name,guest_email,guest_phone,guest_whatsapp,starts_at,session_minutes,modality,note,client_user_id,location").eq("id", id).maybeSingle();
  const data = row.data;
  if (!data) return false;
  const who = await admin.auth.admin.getUserById(data.practitioner_id);
  const to = who.data?.user?.email || "";
  const zone = await admin.from("practitioner_availability").select("tz,city_label").eq("user_id", data.practitioner_id).maybeSingle();
  const tz = zone.data?.tz || "UTC";
  let tzUsed = tz;
  let city = String(zone.data?.city_label || "").trim();
  const location = clip(data.location, 80);
  if (location) {
    city = location;
    const places = await admin.rpc("fa_booking_locations", { p_user: data.practitioner_id });
    const hit = (Array.isArray(places.data) ? places.data : []).find((l: { label?: string }) => String(l?.label || "") === location);
    if (hit?.tz) tzUsed = String(hit.tz);
  }
  let name = realName(data.guest_name);
  let email = clip(data.guest_email, 120);
  let phone = clip(data.guest_phone, 40);
  let whatsapp = clip(data.guest_whatsapp, 40);
  if (data.client_user_id) {
    const labeled = await admin.rpc("fa_client_label", { p_user: data.client_user_id, p_booking: data.guest_name || "" });
    const kind = await admin.from("account_kinds").select("phone,whatsapp").eq("user_id", data.client_user_id).maybeSingle();
    const prof = await admin.from("practitioners").select("name,email,phone,whatsapp").eq("user_id", data.client_user_id).maybeSingle();
    const user = await admin.auth.admin.getUserById(data.client_user_id);
    const meta = (user.data?.user?.user_metadata || {}) as Record<string, unknown>;
    name = realName(labeled.data) || name || realName(prof.data?.name) || realName(meta.full_name || meta.name);
    email = email || clip(user.data?.user?.email, 120) || clip(prof.data?.email, 120);
    phone = phone || clip(kind.data?.phone, 40) || clip(prof.data?.phone, 40) || clip(meta.phone, 40) || clip(user.data?.user?.phone, 40);
    whatsapp = whatsapp || clip(kind.data?.whatsapp, 40) || clip(meta.whatsapp, 40) || (prof.data?.whatsapp ? phone : "");
  }
  name = name || localPart(email);
  const shownWa = whatsapp || phone;
  const link = "https://fasciapp.app/app/?open=inbox&booking=" + id;
  const whoLine = esc(name || "Client") + (data.client_user_id ? "" : " · Guest");
  const when = esc(whenLine(data.starts_at, tzUsed, city) + " · " + data.session_minutes + " min");
  const whereHtml = location ? "Location: " + esc(location) : "";
  const subject = "New session request" + (location ? " · " + location : "");
  const htmlRows = [
    whoLine,
    when,
    whereHtml,
    data.modality ? esc(String(data.modality)) : "",
    data.note ? esc(String(data.note)) : "",
    email ? "Email: " + mailLink(email) : "",
    shownWa ? "WhatsApp: " + waLink(shownWa) : "",
    phone && whatsapp && phone.replace(/[^\d]/g, "") !== whatsapp.replace(/[^\d]/g, "") ? "Phone: " + waLink(phone) : "",
  ].filter(Boolean);
  const textRows = [
    (name || "Client") + (data.client_user_id ? "" : " · Guest"),
    whenLine(data.starts_at, tzUsed, city) + " · " + data.session_minutes + " min",
    location ? "Location: " + location : "",
    data.modality || "",
    data.note || "",
    email ? "Email: " + email : "",
    shownWa ? "WhatsApp: " + shownWa : "",
    phone && phone !== shownWa ? "Phone: " + phone : "",
    link,
  ].filter(Boolean);
  await sendMail(to, subject, mailHtml("New session request", htmlRows, link), textRows.join("\n"));
  return true;
}
