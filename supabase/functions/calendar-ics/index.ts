// Private calendar feed for a practitioner's confirmed FasciApp sessions.
// GET /functions/v1/calendar-ics?t=<token>  ->  text/calendar (iCalendar).
// The token is a per-practitioner secret from fa_calendar_feed(); rotating it stops old links.
// Deploy with verify_jwt off: calendar apps fetch the link without a sign-in.
import { createClient } from "npm:@supabase/supabase-js@2";

const head = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };

export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

export function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Fold lines longer than 75 octets (RFC 5545 3.1).
export function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = out.length ? 74 : 75;
    if (bytes.encode(cur + ch).length > limit) { out.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out.join("\r\n ");
}

type Row = { id: string; starts_at: string; client_name: string | null; modality: string | null; location: string | null; note: string | null };

export function calendar(rows: Row[], minutes: number, now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FasciApp//Calendar Sync//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:FasciApp sessions", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ];
  for (const r of rows) {
    const start = new Date(r.starts_at);
    if (isNaN(start.getTime())) continue;
    const end = new Date(start.getTime() + minutes * 60000);
    const who = String(r.client_name || "").trim() || "Client";
    lines.push(
      "BEGIN:VEVENT",
      "UID:session-" + esc(r.id) + "@fasciapp.app",
      "DTSTAMP:" + stamp(now),
      "DTSTART:" + stamp(start),
      "DTEND:" + stamp(end),
      "SUMMARY:" + esc("FasciApp session · " + who),
    );
    if (r.location) lines.push("LOCATION:" + esc(r.location));
    const desc = [r.modality, "Booked in FasciApp"].filter(Boolean).join(" · ");
    lines.push("DESCRIPTION:" + esc(desc), "STATUS:CONFIRMED", "TRANSP:OPAQUE", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

if (import.meta.main) Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: head });
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: head });
  const url = new URL(req.url);
  const raw = url.searchParams.get("t") || url.pathname.split("/").pop() || "";
  const token = raw.replace(/\.ics$/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response("Not found", { status: 404, headers: head });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const feed = await sb.from("calendar_feeds").select("user_id").eq("token", token).maybeSingle();
  if (feed.error || !feed.data) return new Response("Not found", { status: 404, headers: head });
  const uid = feed.data.user_id as string;
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const [rows, avail] = await Promise.all([
    sb.from("planned_sessions").select("id,starts_at,client_name,modality,location,note")
      .eq("practitioner_id", uid).is("cancelled_at", null).gte("starts_at", since)
      .order("starts_at", { ascending: true }).limit(500),
    sb.from("practitioner_availability").select("session_minutes").eq("user_id", uid).maybeSingle(),
  ]);
  if (rows.error) return new Response("Try again later", { status: 503, headers: head });
  const minutes = Number(avail.data?.session_minutes) || 60;
  const body = calendar((rows.data || []) as Row[], minutes);
  return new Response(req.method === "HEAD" ? null : body, {
    headers: {
      ...head,
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="fasciapp-sessions.ics"',
      "cache-control": "private, max-age=300",
      "x-robots-tag": "noindex",
    },
  });
});
