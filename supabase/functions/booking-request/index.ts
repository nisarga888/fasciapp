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

function mailHtml(title: string, rows: string[], link: string) {
  const body = rows.map((row) => `<p style="margin:0 0 8px;font-size:15px;line-height:1.45;color:#243233">${row}</p>`).join("");
  return `<div style="background:#f6efe4;padding:24px;font-family:Georgia,serif"><div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;padding:24px"><p style="margin:0 0 8px;letter-spacing:.14em;font-size:12px;color:#8A6537">FASCIAPP</p><h1 style="margin:0 0 12px;font-size:22px;color:#02191E">${title}</h1>${body}<p style="margin:18px 0 0"><a href="${link}" style="display:inline-block;background:#C99E67;color:#02191E;text-decoration:none;border-radius:999px;padding:10px 16px;font-weight:700">Open in FasciApp</a></p></div></div>`;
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
    const row = await admin.from("booking_requests").select("practitioner_id,guest_name,guest_email,guest_phone,guest_whatsapp,starts_at,session_minutes,modality,note,client_user_id").eq("id", id).maybeSingle();
    const data = row.data;
    if (!data) return json({ ok: false });
    const who = await admin.auth.admin.getUserById(data.practitioner_id);
    const to = who.data?.user?.email || "";
    const when = new Date(data.starts_at).toUTCString();
    const whoName = data.guest_name || "A signed-in client";
    const contact = [
      data.guest_email ? "Email: " + data.guest_email : "",
      data.guest_whatsapp ? "WhatsApp: " + data.guest_whatsapp : "",
      data.guest_phone ? "Phone: " + data.guest_phone : "",
    ].filter(Boolean).join(" · ");
    const rows = [
      whoName + (data.client_user_id ? "" : " · Guest"),
      when + " · " + data.session_minutes + " min",
      data.modality || "",
      data.note || "",
      contact,
    ].filter(Boolean);
    await sendMail(to, "New session request", mailHtml("New session request", rows, "https://fasciapp.app/app/?inbox=1"), rows.join("\n") + "\n\nhttps://fasciapp.app/app/?inbox=1");
    return json({ ok: true });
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
  const who = await admin.auth.admin.getUserById(practitioner);
  const to = who.data?.user?.email || "";
  const rows = [
    clip(body.name, 80) + " · Guest",
    clip(body.starts_at, 40),
    clip(body.modality, 80),
    clip(body.note, 500),
    [email && "Email: " + email, whatsapp && "WhatsApp: " + whatsapp, phone && "Phone: " + phone].filter(Boolean).join(" · "),
  ].filter(Boolean);
  await sendMail(to, "New session request", mailHtml("New session request", rows, "https://fasciapp.app/app/?inbox=1"), rows.join("\n"));
  return json({ id: placed.data });
});
